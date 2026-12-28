import { Notification } from '../models/Notification'
import { Trade } from '../models/Trade'
import { connectToDatabase } from '../utils/mongoose'
import { getPlayerSession } from '../utils/playerAuth'
import { formatNotification } from '../utils/notifications'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

export default defineEventHandler(async event => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  setResponseHeader(event, 'Cache-Control', 'private, no-store')

  await connectToDatabase()
  const records = await Notification.find({
    recipientKey: normalizeDeckIdentityKey(session.user),
    readAt: null,
  }).sort({ createdAt: -1, _id: -1 }).limit(50).lean()
  // Older trade notifications did not record who they mention: take it from the trade.
  const missing = [...new Set(records.filter(record => !record.players?.length && record.tradeId).map(record => record.tradeId!))]
  if (missing.length) {
    const trades = await Trade.find({ _id: { $in: missing } }).select('requester owner').lean().catch(() => [])
    const byId = new Map(trades.map(trade => [String(trade._id), [trade.requester, trade.owner]]))
    for (const record of records) {
      if (!record.players?.length && record.tradeId) record.players = byId.get(record.tradeId)
    }
  }
  return records.map(formatNotification)
})
