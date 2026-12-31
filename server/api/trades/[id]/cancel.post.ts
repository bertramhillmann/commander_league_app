import { connectToDatabase } from '../../../utils/mongoose'
import { Trade } from '../../../models/Trade'
import { formatTrade, isUnannounced, loadTradeForParticipant, requireOpenTrade, tradeEvent } from '../../../utils/trades'
import { noteTradeCancelled } from '../../../utils/denied'

// Either player can call a trade off. No cards move. One opened empty in which nothing
// happened yet goes away without a word: the other player never heard of it.
// { untouched: true } only does the latter (the trade dialog closing on such a trade):
// a trade with something in it by now stays open.
export default defineEventHandler(async (event) => {
  const body = await readBody<{ untouched?: unknown }>(event).catch(() => null)
  await connectToDatabase()
  const { trade, me } = await loadTradeForParticipant(event)
  requireOpenTrade(trade)

  if (isUnannounced(trade)) {
    const removed = await Trade.deleteOne({ _id: trade._id, status: 'open', silent: true, lastEvent: null })
    if (removed.deletedCount) {
      const closedAt = new Date()
      return { trade: formatTrade({ ...trade, status: 'closed', outcome: 'cancelled', closedBy: me.name, closedAt, updatedAt: closedAt }) }
    }
  }
  if (body?.untouched === true) {
    const current = await Trade.findById(trade._id).lean()
    return { trade: formatTrade(current ?? trade) }
  }

  const updated = await Trade.findOneAndUpdate(
    { _id: trade._id, status: 'open' },
    {
      $set: {
        status: 'closed',
        outcome: 'cancelled',
        closedBy: me.name,
        closedAt: new Date(),
        requesterConfirmed: false,
        ownerConfirmed: false,
        lastEvent: tradeEvent('cancelled', me),
      },
    },
    { new: true },
  ).lean()
  if (!updated) requireOpenTrade({ status: 'closed' })
  // Cards on both sides, called off (DENIED: server/utils/denied).
  noteTradeCancelled(updated!, me)

  return { trade: formatTrade(updated!) }
})
