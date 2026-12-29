import { connectToDatabase } from '../utils/mongoose'
import { Trade } from '../models/Trade'
import { getPlayerSession } from '../utils/playerAuth'
import { formatTrade, visibleTradesFilter } from '../utils/trades'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

// A player's trades, both ways. ?status=open|closed|all (default open), or
// unexchanged: own completed trades whose cards the player still has to hand over.
// ?player=<name> looks at someone else's trades: only their finished ones are
// public, so for another player the status is always "closed".
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const { status, player } = getQuery(event)
  const ownKey = normalizeDeckIdentityKey(session.user)
  const requestedKey = typeof player === 'string' && player.trim() ? normalizeDeckIdentityKey(player) : ownKey
  const isSelf = requestedKey === ownKey

  const statusFilter = !isSelf
    ? { status: 'closed' }
    : status === 'all' ? {} : { status: status === 'closed' || status === 'unexchanged' ? 'closed' : 'open' }
  // A trade opened empty shows up for the other player once something happened in it.
  const sides = isSelf && status === 'unexchanged'
    ? { $or: [{ requesterKey: requestedKey, requesterExchanged: false }, { ownerKey: requestedKey, ownerExchanged: false }] }
    : visibleTradesFilter(requestedKey)

  await connectToDatabase()
  const trades = await Trade.find({ ...sides, ...statusFilter })
    .sort({ updatedAt: -1 })
    .lean()

  // The conversation stays between the two players.
  const formatted = trades.map(formatTrade)
  return { trades: isSelf ? formatted : formatted.map((trade) => ({ ...trade, comments: [] })) }
})
