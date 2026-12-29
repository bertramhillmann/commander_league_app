import mongoose from 'mongoose'
import { connectToDatabase } from '../../../utils/mongoose'
import { QuickTrade } from '../../../models/QuickTrade'
import { getPlayerSession } from '../../../utils/playerAuth'
import { acceptQuickTrade, announceQuickTrade, quickTradeStatus } from '../../../utils/quickTrades'
import { formatTrade, tradeDeckImpact } from '../../../utils/trades'
import { TradeTransferError } from '../../../utils/tradeTransfer'

/**
 * Answers a quick trade from the chat: { action: 'accept' | 'decline', acceptDeckRemoval } by
 * the player it was offered to, { action: 'withdraw' } by its writer. Accepting completes the trade.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  const id = getRouterParam(event, 'id') ?? ''
  const body = await readBody<{ action?: unknown, acceptDeckRemoval?: unknown }>(event).catch(() => null)
  const action = body?.action
  if (action !== 'accept' && action !== 'decline' && action !== 'withdraw') {
    throw createError({ statusCode: 400, statusMessage: 'action must be accept, decline or withdraw' })
  }

  await connectToDatabase()
  const offer = mongoose.isValidObjectId(id) ? await QuickTrade.findById(id).lean() : null
  // Anyone else gets a 404 too, so ids reveal nothing.
  if (!offer || (offer.fromKey !== session.userKey && offer.toKey !== session.userKey)) {
    throw createError({ statusCode: 404, statusMessage: 'This quick trade has expired' })
  }
  if (session.userKey !== (action === 'withdraw' ? offer.fromKey : offer.toKey)) {
    throw createError({ statusCode: 403, statusMessage: 'Only the other player can do that' })
  }
  const closed = () => createError({ statusCode: 409, statusMessage: 'This quick trade is no longer open' })
  if (quickTradeStatus(offer) !== 'open') throw closed()

  if (action !== 'accept') {
    const status = action === 'decline' ? 'declined' as const : 'withdrawn' as const
    const updated = await QuickTrade.updateOne({ _id: offer._id, status: 'open' }, { $set: { status } })
    if (updated.modifiedCount !== 1) throw closed()
    announceQuickTrade(offer, status)
    return { status }
  }

  // Giving away the last copy of a card a deck plays takes it out of that deck: ask first.
  if (body?.acceptDeckRemoval !== true) {
    const deckImpact = await tradeDeckImpact({
      requester: offer.from,
      requesterKey: offer.fromKey,
      owner: offer.to,
      ownerKey: offer.toKey,
      offeredCards: offer.offeredCards,
      requestedCards: offer.requestedCards,
    }, 'owner')
    if (deckImpact.length) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Some of your cards in this trade are in your decks. Confirm that they may be removed.',
        data: { deckImpact },
      })
    }
  }

  let trade: Awaited<ReturnType<typeof acceptQuickTrade>>
  try {
    trade = await acceptQuickTrade(offer)
  } catch (error) {
    if (!(error instanceof TradeTransferError)) throw error
    throw createError({ statusCode: 409, statusMessage: error.message })
  }
  if (!trade) throw closed()
  const tradeId = trade._id.toString()
  announceQuickTrade(offer, 'accepted', tradeId)
  return { status: 'accepted' as const, tradeId, trade: formatTrade(trade) }
})
