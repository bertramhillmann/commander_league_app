import { connectToDatabase } from '../utils/mongoose'
import { Player } from '../models/Player'
import { Decklist } from '../models/Decklist'
import { decklistIdentity } from '../utils/decklists'
import { buildPlayerLookup } from '../utils/playerData'
import { getPlayerSession, isAdminUser } from '../utils/playerAuth'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  const config = useRuntimeConfig()
  const body = await readBody<{ playerName?: string; commanderName?: string; retired?: boolean }>(event)
  const playerName = (body.playerName ?? '').trim()
  const commanderName = (body.commanderName ?? '').trim()

  if (!session || !playerName || !commanderName) {
    throw createError({ statusCode: 400, statusMessage: 'playerName and commanderName are required' })
  }
  if (normalizeDeckIdentityKey(session.user) !== normalizeDeckIdentityKey(playerName) && !isAdminUser(config.admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'You can only retire your own commanders' })
  }

  await connectToDatabase()
  const { query } = buildPlayerLookup(playerName)
  const player = await Player.findOne(query).select('name nameKey').lean()
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })

  await Decklist.updateOne(
    decklistIdentity(player, commanderName),
    {
      $set: { playerName: player.name, retired: Boolean(body.retired) },
      $setOnInsert: { commanderName },
    },
    { upsert: true },
  )
  return { ok: true, retired: Boolean(body.retired) }
})
