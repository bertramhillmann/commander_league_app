import { connectToDatabase } from '../../../utils/mongoose'
import { CrossTrade } from '../../../models/CrossTrade'
import { formatCrossTrade, loadCrossTradeForParticipant, notifyCrossTrade } from '../../../utils/crossTrades'

// Any player of an open cross trade can call it off, for everyone: nothing changes hands.
export default defineEventHandler(async (event) => {
  await connectToDatabase()
  const { trade, me } = await loadCrossTradeForParticipant(event)
  const updated = await CrossTrade.findOneAndUpdate(
    { _id: trade._id, status: 'open' },
    {
      $set: {
        status: 'closed',
        outcome: 'cancelled',
        closedBy: me.name,
        closedAt: new Date(),
        lastEvent: { kind: 'cancelled', actor: me.name, actorKey: me.nameKey },
      },
    },
    { new: true },
  ).lean()
  if (!updated) throw createError({ statusCode: 409, statusMessage: 'This cross trade is closed' })
  void notifyCrossTrade(updated, 'cancelled', me)
  return { crossTrade: formatCrossTrade(updated) }
})
