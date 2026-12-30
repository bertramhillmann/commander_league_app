import { connectToDatabase } from '../../utils/mongoose'
import { getPlayerSession } from '../../utils/playerAuth'
import { CrossTrade } from '../../models/CrossTrade'
import { formatCrossTrade } from '../../utils/crossTrades'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

// The signed-in player's cross trades: the open ones, and those closed in the last 30 days.
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  await connectToDatabase()
  const key = normalizeDeckIdentityKey(session.user)
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  const trades = await CrossTrade.find({
    'participants.nameKey': key,
    $or: [{ status: 'open' }, { closedAt: { $gte: since } }],
  }).sort({ updatedAt: -1 }).limit(50).lean()
  return trades.map(formatCrossTrade)
})
