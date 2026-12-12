import { connectToDatabase } from '../utils/mongoose'
import { Trade } from '../models/Trade'
import { getPlayerSession } from '../utils/playerAuth'
import { formatTrade } from '../utils/trades'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

// The signed-in player's trades, both ways. ?status=open|closed|all (default open).
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const { status } = getQuery(event)
  const statusFilter = status === 'all' ? {} : { status: status === 'closed' ? 'closed' : 'open' }
  const key = normalizeDeckIdentityKey(session.user)

  await connectToDatabase()
  const trades = await Trade.find({ $or: [{ requesterKey: key }, { ownerKey: key }], ...statusFilter })
    .sort({ updatedAt: -1 })
    .lean()

  return { trades: trades.map(formatTrade) }
})
