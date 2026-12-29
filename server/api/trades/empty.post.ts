import { connectToDatabase } from '../../utils/mongoose'
import { Player } from '../../models/Player'
import { Trade } from '../../models/Trade'
import { getPlayerSession } from '../../utils/playerAuth'
import { buildPlayerLookup, ensurePlayerExists } from '../../utils/playerData'
import { formatTrade } from '../../utils/trades'

/**
 * Opens a trade with another player ({ with }) with nothing in it yet, e.g. to give them
 * L-Points alone. Two players share one open trade: if they have one, that one opens.
 * The new trade records no event, so the other player gets no missive and does not see
 * it until something is put into it (see isUnannounced).
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const body = await readBody<{ with?: unknown }>(event).catch(() => null)
  const otherName = typeof body?.with === 'string' ? body.with.trim() : ''
  if (!otherName) throw createError({ statusCode: 400, statusMessage: 'with is required' })

  await connectToDatabase()
  const other = await Player.findOne(buildPlayerLookup(otherName).query).select('name nameKey').lean()
  if (!other?.nameKey) throw createError({ statusCode: 404, statusMessage: 'Player not found' })
  const me = await ensurePlayerExists(session.user)
  if (me.nameKey === other.nameKey) {
    throw createError({ statusCode: 400, statusMessage: 'You cannot trade with yourself' })
  }

  const existing = await Trade.findOne({
    status: 'open',
    $or: [
      { requesterKey: me.nameKey, ownerKey: other.nameKey },
      { requesterKey: other.nameKey, ownerKey: me.nameKey },
    ],
  }).sort({ updatedAt: -1 }).lean()
  if (existing) return { created: false, trade: formatTrade(existing) }

  const trade = await Trade.create({
    requester: me.name,
    requesterKey: me.nameKey,
    owner: other.name,
    ownerKey: other.nameKey,
    requestedCards: [],
    offeredCards: [],
    revision: 1,
    silent: true,
  })
  return { created: true, trade: formatTrade(trade.toObject()) }
})
