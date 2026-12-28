import { connectToDatabase } from '../../../utils/mongoose'
import { Trade } from '../../../models/Trade'
import { formatTrade, loadTradeForParticipant, requireOpenTrade, tradeEvent } from '../../../utils/trades'

// Either player can call a trade off. No cards move.
export default defineEventHandler(async (event) => {
  await connectToDatabase()
  const { trade, me } = await loadTradeForParticipant(event)
  requireOpenTrade(trade)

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

  return { trade: formatTrade(updated!) }
})
