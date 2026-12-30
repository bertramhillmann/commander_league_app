import { connectToDatabase } from '../../../utils/mongoose'
import { QuickTrade } from '../../../models/QuickTrade'
import { chatObstacle, publishChat } from '../../../utils/chat'
import { assertOwnLoosterPoints } from '../../../utils/loosterBalance'
import { getPlayerSession } from '../../../utils/playerAuth'
import { findPlayerPair } from '../../../utils/playerData'
import { resolveQuickTradeCards } from '../../../utils/quickTrades'
import { tradeDeckImpact } from '../../../utils/trades'
import { normalizeChatText } from '~/utils/chat'
import { parseQuickTrade, QUICK_TRADE_EXAMPLE } from '~/utils/quickTrade'

/**
 * Offers another player a quick trade, as written in the chat: { to, text, acceptDeckRemoval }.
 * It reaches them as a chat message they can confirm (see ./[id].post). Like any chat message,
 * it needs them to be connected.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const body = await readBody<{ to?: unknown, text?: unknown, acceptDeckRemoval?: unknown }>(event).catch(() => null)
  const toName = typeof body?.to === 'string' ? body.to.trim() : ''
  const text = normalizeChatText(body?.text)
  const terms = parseQuickTrade(text)
  if (!toName) throw createError({ statusCode: 400, statusMessage: 'to is required' })
  if (!terms) throw createError({ statusCode: 400, statusMessage: `Write it like this: ${QUICK_TRADE_EXAMPLE}` })

  await connectToDatabase()
  const { me, other } = await findPlayerPair(session.user, toName)

  const [offeredCards, requestedCards] = await Promise.all([
    resolveQuickTradeCards(me, terms.gives.cards, true),
    resolveQuickTradeCards(other, terms.gets.cards, false),
  ])
  await assertOwnLoosterPoints(me.nameKey, terms.gives.points)

  // The offer is the writer's confirmation: they agree now to cards leaving their decks.
  if (body?.acceptDeckRemoval !== true) {
    const deckImpact = await tradeDeckImpact({
      requester: me.name, requesterKey: me.nameKey, owner: other.name, ownerKey: other.nameKey, offeredCards, requestedCards,
    }, 'requester')
    if (deckImpact.length) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Some of these cards are in your decks. Confirm that they may be removed.',
        data: { deckImpact },
      })
    }
  }

  const obstacle = chatObstacle(me.nameKey, other.nameKey)
  if (obstacle) {
    throw createError({
      statusCode: 409,
      statusMessage: obstacle === 'offline' ? `${other.name} is offline` : 'Too many messages at once',
    })
  }

  const offer = await QuickTrade.create({
    from: me.name,
    fromKey: me.nameKey,
    to: other.name,
    toKey: other.nameKey,
    offeredCards,
    offeredPoints: terms.gives.points,
    requestedCards,
    requestedPoints: terms.gets.points,
  })
  const message = publishChat({
    // The message goes by the offer's id, so what becomes of it finds its way back here.
    id: offer._id.toString(),
    from: me.nameKey,
    to: other.nameKey,
    fromName: me.name,
    text,
    trade: {
      gives: { cards: offeredCards.map((card) => card.name), points: terms.gives.points },
      gets: { cards: requestedCards.map((card) => card.name), points: terms.gets.points },
      status: 'open',
    },
  })
  return { message }
})
