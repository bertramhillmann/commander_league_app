import { connectToDatabase } from '../../../utils/mongoose'
import { Trade } from '../../../models/Trade'
import { assertOwnLoosterPoints } from '../../../utils/loosterBalance'
import { describePoints, formatTrade, isUnannounced, loadTradeForParticipant, pointsField, requireOpenTrade, tradeEvent } from '../../../utils/trades'
import { roundLoosterPoints } from '~/utils/loosterPoints'

// Sets the L-Points the signed-in player gives in a trade ({ points }; 0 takes them out).
// Like cards, the other player's can be taken out too ({ side, points: 0 }), but nobody can
// offer them for someone else. Any change resets both confirmations.
export default defineEventHandler(async (event) => {
  const body = await readBody<{ points?: unknown, side?: unknown }>(event).catch(() => null)
  const points = typeof body?.points === 'number' && Number.isFinite(body.points) ? roundLoosterPoints(body.points) : -1
  if (points < 0) {
    throw createError({ statusCode: 400, statusMessage: 'Enter how many L-Points you want to give' })
  }

  await connectToDatabase()
  const { trade, role, me } = await loadTradeForParticipant(event)
  requireOpenTrade(trade)

  const mine = pointsField(role)
  const field = body?.side === 'requested' ? 'requestedPoints' : body?.side === 'offered' ? 'offeredPoints' : mine
  if (field !== mine && points > 0) {
    throw createError({ statusCode: 403, statusMessage: 'You can only offer your own L-Points' })
  }
  const before = trade[field] ?? 0
  if (points === before) return { trade: formatTrade(trade) }
  await assertOwnLoosterPoints(me.nameKey, points)

  const updated = await Trade.findOneAndUpdate(
    { _id: trade._id, status: 'open' },
    {
      $set: {
        [field]: points,
        requesterConfirmed: false,
        ownerConfirmed: false,
        // The first thing in a trade opened empty: the other player hears of it as a new offer.
        lastEvent: points > 0
          ? tradeEvent(isUnannounced(trade) ? 'offered' : 'points-offered', me, describePoints(points))
          : tradeEvent('points-removed', me, describePoints(before)),
      },
      $inc: { revision: 1 },
    },
    { new: true },
  ).lean()
  if (!updated) requireOpenTrade({ status: 'closed' })

  return { trade: formatTrade(updated!) }
})
