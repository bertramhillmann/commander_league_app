import { connectToDatabase } from '../../utils/mongoose'
import { getPlayerSession } from '../../utils/playerAuth'
import { findPlayerPair } from '../../utils/playerData'
import { normalizePrinting } from '../../utils/cardpoolCards'
import { formatTrade, sendPaperTrade } from '../../utils/trades'
import { TradeTransferError } from '../../utils/tradeTransfer'
import { isTradableCard, untradableReason, type TradeCard } from '~/utils/cardpool'

const MAX_CARDS = 100

/**
 * Cards the signed-in player handed another player in person and scanned: { receiver,
 * cards: [{ name, printing }], acceptDeckRemoval }. They move at once, one copy per entry.
 * The receiver does not confirm: they hold the cards already, and are notified.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const body = await readBody<{ receiver?: unknown, cards?: unknown, acceptDeckRemoval?: unknown }>(event)
  const receiverName = typeof body?.receiver === 'string' ? body.receiver.trim() : ''
  if (!receiverName) {
    throw createError({ statusCode: 400, statusMessage: 'Who gets the cards?' })
  }
  const cards: TradeCard[] = (Array.isArray(body?.cards) ? body.cards : []).flatMap((card: any) => {
    const name = typeof card?.name === 'string' ? card.name.trim() : ''
    if (!name || name.length > 200) return []
    const printing = normalizePrinting(card.printing)
    return [{ name, ...(printing ? { printing } : {}), ...(card.foil === true ? { foil: true } : {}) }]
  })
  if (!cards.length) {
    throw createError({ statusCode: 400, statusMessage: 'No cards were scanned' })
  }
  if (cards.length > MAX_CARDS) {
    throw createError({ statusCode: 400, statusMessage: `Hand over at most ${MAX_CARDS} cards at once` })
  }
  const untradable = cards.find((card) => !isTradableCard(card.name))
  if (untradable) {
    throw createError({ statusCode: 400, statusMessage: untradableReason(untradable.name) })
  }

  await connectToDatabase()
  const { me, other: receiver } = await findPlayerPair(session.user, receiverName)

  try {
    const { trade, matched } = await sendPaperTrade(
      me,
      receiver,
      cards,
      body?.acceptDeckRemoval === true,
    )
    return { trade: formatTrade(trade), matched }
  } catch (error) {
    if (!(error instanceof TradeTransferError)) throw error
    throw createError({ statusCode: 409, statusMessage: error.message })
  }
})
