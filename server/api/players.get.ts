import { connectToDatabase } from '../utils/mongoose'
import { Player } from '../models/Player'
import { ensurePlayerExists } from '../utils/playerData'
import { parsePlayerLogins } from '~/server/utils/playerAuth'

// Login players only need to be upserted once per server process, not on every
// request (this endpoint is hit on every league load).
let ensuredLoginPlayers: { source: string; done: Promise<unknown> } | null = null

function ensureLoginPlayers(playerLogins: string | undefined) {
  const source = playerLogins ?? ''
  if (ensuredLoginPlayers?.source !== source) {
    const loginPlayers = Object.values(parsePlayerLogins(playerLogins))
      .map((entry) => entry.username)
    const done = Promise.all(loginPlayers.map((playerName) => ensurePlayerExists(playerName)))
    ensuredLoginPlayers = { source, done }
    done.catch(() => {
      if (ensuredLoginPlayers?.done === done) ensuredLoginPlayers = null
    })
  }
  return ensuredLoginPlayers.done
}

/**
 * The players of the current league, by name. Dormant players are left out, so
 * pickers (new game, shop, trades) only offer active ones.
 * `?details=1` lists every player instead, as `{ name, dormant }`: the league
 * computation needs all names to replay old games of dormant players.
 */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const details = ['1', 'true'].includes(String(getQuery(event).details ?? ''))

  await connectToDatabase()
  await ensureLoginPlayers(config.playerLogins)

  if (details) {
    const players = await Player.find({})
      .sort({ name: 1 })
      .select('name dormant')
      .lean()
    return players.map((player) => ({ name: player.name, dormant: Boolean(player.dormant) }))
  }

  const players = await Player.find({ dormant: { $ne: true } })
    .sort({ name: 1 })
    .select('name')
    .lean()

  return players.map((player) => player.name)
})
