import { connectToDatabase } from '../../utils/mongoose'
import { Game, type IGamePlayer } from '../../models/Game'
import { loadDecklistsByPlayer } from '../../utils/decklists'
import { fetchArchidektDeck } from '../../utils/archidekt'
import { getPlayerSession, isAdminUser } from '../../utils/playerAuth'
import { formatPlayerName } from '~/utils/playerNames'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { leagueYearForDate } from '~/utils/leagueSettings'

type GameUpdatePlayerInput = {
  name: string
  commander: string
  placement: number
  eliminations?: number | null
  eliminatedBy?: string | null
  commanderCasts?: number | null
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const session = getPlayerSession(event)

  if (!session || !isAdminUser(config.admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const gameId = getRouterParam(event, 'gameId')
  if (!gameId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing game id' })
  }

  const body = await readBody<{
    date?: string
    hidden?: boolean
    players?: GameUpdatePlayerInput[]
  }>(event)

  const update: Record<string, unknown> = {}

  if (body.date !== undefined) {
    if (!body.date) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid game date' })
    }
    update.date = new Date(body.date)
    if (Number.isNaN((update.date as Date).getTime())) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid game date' })
    }
    // A game moved to another year moves to that year's league.
    update.league = leagueYearForDate(update.date as Date)
  }

  if (body.hidden !== undefined) {
    update.hidden = Boolean(body.hidden)
  }

  if (body.players !== undefined) {
    if (!Array.isArray(body.players) || body.players.length < 2) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid game data' })
    }

    await connectToDatabase()
    // The edit form does not know who eliminated whom or the table's statistics: keep what the table recorded.
    const existing = await Game.findOne({ gameId }).select('players.name players.eliminatedBy players.playStats')
      .lean<{ players?: Array<Pick<IGamePlayer, 'name' | 'eliminatedBy' | 'playStats'>> }>()
    const recorded = new Map((existing?.players ?? []).map(player => [player.name, player]))
    update.players = (await enrichPlayersWithDecklists(body.players)).map((player, index) => {
      const given = body.players![index]?.eliminatedBy
      const before = recorded.get(player.name)
      const killer = given !== undefined ? given : before?.eliminatedBy ?? null
      return {
        ...player,
        eliminatedBy: typeof killer === 'string' && killer.trim() ? formatPlayerName(killer) : null,
        ...(before?.playStats ? { playStats: before.playStats } : {}),
      }
    })
  } else {
    await connectToDatabase()
  }

  if (Object.keys(update).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No changes provided' })
  }

  const updated = await Game.findOneAndUpdate(
    { gameId },
    { $set: update },
    { new: true },
  ).lean()

  if (!updated) {
    throw createError({ statusCode: 404, statusMessage: 'Game not found' })
  }

  return { ok: true, game: updated }
})

async function enrichPlayersWithDecklists(players: GameUpdatePlayerInput[]) {
  const normalizedPlayers = players.map((player) => ({
    name: formatPlayerName(player.name),
    commander: player.commander.trim(),
    placement: Math.max(1, Math.round(player.placement)),
    eliminations: player.eliminations ?? null,
    commanderCasts: player.commanderCasts ?? null,
  }))

  const uniquePlayerNames = [...new Set(normalizedPlayers.map((player) => player.name))]
  const playerDeckMap = await loadDecklistsByPlayer(uniquePlayerNames)

  const fetchedDeckCache = new Map<string, Awaited<ReturnType<typeof fetchArchidektDeck>> | null>()

  return Promise.all(
    normalizedPlayers.map(async (player) => {
      const commanderKey = normalizeDeckIdentityKey(player.commander)
      const savedDeck = (playerDeckMap.get(player.name) ?? [])
        .find((deck) =>
          deck.commanderNameKey === commanderKey || normalizeDeckIdentityKey(deck.commanderName) === commanderKey,
        )

      let decklist: Awaited<ReturnType<typeof fetchArchidektDeck>> | null = null

      if (savedDeck?.archidektDeckId) {
        if (fetchedDeckCache.has(savedDeck.archidektDeckId)) {
          decklist = fetchedDeckCache.get(savedDeck.archidektDeckId) ?? null
        } else {
          try {
            decklist = await fetchArchidektDeck(savedDeck.archidektDeckId)
          } catch {
            decklist = null
          }
          fetchedDeckCache.set(savedDeck.archidektDeckId, decklist)
        }
      }

      return {
        name: player.name,
        commander: player.commander,
        placement: player.placement,
        points: null,
        eliminations: player.eliminations,
        commanderCasts: player.commanderCasts,
        decklist,
      }
    }),
  )
}
