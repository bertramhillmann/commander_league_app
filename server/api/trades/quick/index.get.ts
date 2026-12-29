import mongoose from 'mongoose'
import { connectToDatabase } from '../../../utils/mongoose'
import { QuickTrade } from '../../../models/QuickTrade'
import { getPlayerSession } from '../../../utils/playerAuth'
import { quickTradeStatus } from '../../../utils/quickTrades'

const MAX_IDS = 50

/**
 * What became of quick trades the signed-in player is part of (?ids=a,b): for chats that
 * were not open when the other player answered. Ones that are gone have expired.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  const ids = String(getQuery(event).ids ?? '').split(',').filter((id) => /^[a-f\d]{24}$/.test(id)).slice(0, MAX_IDS)
  if (!ids.length) return { trades: [] }

  await connectToDatabase()
  const offers = await QuickTrade.find({
    _id: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) },
    $or: [{ fromKey: session.userKey }, { toKey: session.userKey }],
  }).select('status tradeId createdAt').lean()
  const byId = new Map(offers.map((offer) => [offer._id.toString(), offer]))
  return {
    trades: ids.map((id) => {
      const offer = byId.get(id)
      return {
        id,
        status: offer ? quickTradeStatus(offer) : 'expired' as const,
        ...(offer?.tradeId ? { tradeId: offer.tradeId } : {}),
      }
    }),
  }
})
