import { connectToDatabase } from '../../../../utils/mongoose'
import { Player } from '../../../../models/Player'
import { getPlayerSession, isAdminUser } from '../../../../utils/playerAuth'
import { buildPlayerLookup } from '../../../../utils/playerData'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/**
 * Closes a player's starting set: no more cards can be added as part of it.
 * The player does this once every card of their booster display is scanned;
 * an admin can do it for them. With { reopen: true } an admin opens it again.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  const isAdmin = isAdminUser(useRuntimeConfig().admins, session.user)
  const isOwner = normalizeDeckIdentityKey(session.user) === normalizeDeckIdentityKey(playerName)
  const body = await readBody<{ reopen?: unknown }>(event).catch(() => null)
  const reopen = body?.reopen === true
  if (reopen ? !isAdmin : !isOwner && !isAdmin) {
    throw createError({ statusCode: 403, statusMessage: reopen ? 'Only admins can reopen a starting set' : 'You can only finalize your own starting set' })
  }

  await connectToDatabase()
  const { query } = buildPlayerLookup(playerName)
  const player = await Player.findOne(query).select('initialSet').lean()
  if (!player?.initialSet) throw createError({ statusCode: 400, statusMessage: 'No starting set has been added yet' })

  await Player.updateOne(query, { $set: { 'initialSet.finalizedAt': reopen ? null : new Date() } })
  return { ok: true, finalized: !reopen }
})
