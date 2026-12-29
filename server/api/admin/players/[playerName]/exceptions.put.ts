import { noStore, requireAdminSession } from '../../../../utils/playerAuth'
import { connectToDatabase } from '../../../../utils/mongoose'
import { Player } from '../../../../models/Player'
import { Settings } from '../../../../models/Settings'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { hasRatingExceptions, normalizeRatingExceptions } from '~/utils/leagueSettings'

/**
 * Sets a player's rating exceptions (utils/leagueSettings: PlayerRatingExceptions): seasons that
 * count with fewer than the minimum games, commanders that count as tributes with fewer games,
 * and colours the colour rule treats as covered. They replace the player's earlier ones; an
 * empty set removes them. Stored in the league settings, so every rating reads them. Admins only.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const admin = requireAdminSession(event)
  const nameKey = normalizeDeckIdentityKey(getRouterParam(event, 'playerName', { decode: true }) ?? '')
  const body = await readBody<{ seasons?: unknown, commanders?: unknown, colors?: unknown }>(event).catch(() => null)
  if (!body || typeof body !== 'object') throw createError({ statusCode: 400, statusMessage: 'Nothing to save.' })

  await connectToDatabase()
  const player = nameKey ? await Player.findOne({ nameKey }).select('name nameKey').lean() : null
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })

  const exceptions = normalizeRatingExceptions(body)
  const path = `ratingExceptions.${player.nameKey}`
  await Settings.findOneAndUpdate(
    { key: 'league' },
    hasRatingExceptions(exceptions) ? { $set: { [path]: exceptions } } : { $unset: { [path]: 1 } },
    { upsert: true, setDefaultsOnInsert: true, strict: false },
  )

  console.info(`[Players] ${admin.user} set the rating exceptions of ${player.name}: ${JSON.stringify(exceptions)}`)
  return { ok: true, name: player.name, exceptions }
})
