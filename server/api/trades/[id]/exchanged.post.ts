import { connectToDatabase } from '../../../utils/mongoose'
import { Trade } from '../../../models/Trade'
import { describeCards, formatTrade, loadTradeForParticipant, tradeEvent } from '../../../utils/trades'

// Marks the signed-in player's half of a completed trade as exchanged: they handed the
// cards over or sent them. { exchanged: false } takes that back (a slip of the finger).
// Only online trades track this: cards scanned with Paper Trade Cards are handed over already.
export default defineEventHandler(async (event) => {
  const body = await readBody<{ exchanged?: unknown }>(event)
  const exchanged = body?.exchanged !== false

  await connectToDatabase()
  const { trade, role, me } = await loadTradeForParticipant(event)
  if (trade.status !== 'closed' || trade.outcome !== 'completed') {
    throw createError({ statusCode: 409, statusMessage: 'Only completed trades are exchanged' })
  }
  const field = role === 'requester' ? 'requesterExchanged' : 'ownerExchanged'
  if (typeof trade[field] !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: 'You have no cards to hand over in this trade' })
  }

  const myCards = (role === 'requester' ? trade.offeredCards : trade.requestedCards) ?? []
  const updated = await Trade.findOneAndUpdate(
    { _id: trade._id, [field]: { $exists: true } },
    {
      $set: {
        [field]: exchanged,
        // The other player hears that their cards are on the way; taking it back is not news.
        ...(exchanged && !trade[field] ? { lastEvent: tradeEvent('exchanged', me, describeCards(myCards.map((card) => card.name))) } : {}),
      },
    },
    // Past trades are listed by their last change: this one keeps its place.
    { new: true, timestamps: false },
  ).lean()

  return { trade: formatTrade(updated ?? trade) }
})
