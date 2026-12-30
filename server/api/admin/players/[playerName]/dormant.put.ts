import { scheduleRole } from '../../../../discord/roles'
import { noStore, requireAdminSession } from '../../../../utils/playerAuth'
import { Player } from '../../../../models/Player'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/**
 * Sets a player dormant (or active again). A dormant player keeps their games,
 * cardpool and purchases, but is left out of the current league: standings,
 * tables and player pickers. Admins only.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const admin = requireAdminSession(event)
  const nameKey = normalizeDeckIdentityKey(getRouterParam(event, 'playerName', { decode: true }) ?? '')
  const body = await readBody<{ dormant?: unknown }>(event)
  if (typeof body?.dormant !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: 'dormant must be true or false' })
  }

  const dormant = body.dormant
  const player = nameKey
    ? await Player.findOneAndUpdate(
      { nameKey },
      { $set: { dormant, dormantSince: dormant ? new Date() : null } },
      { new: true },
    ).select('name dormant dormantSince').lean()
    : null
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })

  scheduleRole(nameKey)
  console.info(`[Players] ${admin.user} set ${player.name} ${dormant ? 'dormant' : 'active'}`)
  return {
    ok: true,
    name: player.name,
    dormant: Boolean(player.dormant),
    dormantSince: player.dormantSince?.toISOString() ?? null,
  }
})
