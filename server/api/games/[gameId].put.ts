import { connectToDatabase } from '../../utils/mongoose'
import { Game, type IGamePlayer } from '../../models/Game'
import { loadDecklistsByPlayer } from '../../utils/decklists'
import { fetchArchidektDeck } from '../../utils/archidekt'
import { getPlayerSession, isAdminUser } from '../../utils/playerAuth'
import { checkFirstGameDeadline, firstGameDeadlineMessage } from '../../utils/firstGameDeadline'
import { formatPlayerName } from '~/utils/playerNames'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { leagueYearForDate } from '~/utils/leagueSettings'
import { isWallTime, leagueDayEnd, leagueTimeOf, parseGameStart } from '~/utils/timeZone'
import { MAX_RECORDED_PLAYERS, MIN_RECORDED_PLAYERS } from '~/utils/play'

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
    /** The day the game started (YYYY-MM-DD, German time), or a full ISO moment. */
    date?: string
    /** When it started, HH:MM German time; without it a new day keeps the game's start time. */
    time?: string
    hidden?: boolean
    players?: GameUpdatePlayerInput[]
  }>(event)

  const update: Record<string, unknown> = {}

  if (body.date !== undefined) {
    let time = body.time
    if (!isWallTime(time)) {
      // Only the day was sent (older app builds): keep the time the game started at.
      await connectToDatabase()
      const existing = await Game.findOne({ gameId }).select('date').lean()
      time = existing?.date ? leagueTimeOf(existing.date) : undefined
    }
    const startedAt = parseGameStart(body.date, time)
    if (!startedAt) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid game date' })
    }
    update.date = startedAt
    // A game moved to another year moves to that year's league.
    update.league = leagueYearForDate(startedAt)
  }

  if (body.hidden !== undefined) {
    update.hidden = Boolean(body.hidden)
  }

  if (body.players !== undefined) {
    if (!Array.isArray(body.players)) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid game data' })
    }
    if (body.players.length < MIN_RECORDED_PLAYERS || body.players.length > MAX_RECORDED_PLAYERS) {
      throw createError({ statusCode: 400, statusMessage: `A game needs ${MIN_RECORDED_PLAYERS} to ${MAX_RECORDED_PLAYERS} players.` })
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

  // "First Game Until": a game moved past that day, or given new players after it, can only
  // have players who joined by then. Players a game already had after that day keep their place.
  if (update.date !== undefined || update.players !== undefined) {
    const before = await Game.findOne({ gameId }).select('date players.name')
      .lean<{ date?: Date | string, players?: Array<{ name: string }> }>()
    if (before) {
      const startedAt = update.date instanceof Date ? update.date : new Date(before.date as Date | string)
      const names = update.players !== undefined
        ? (update.players as Array<{ name: string }>).map((player) => player.name)
        : (before.players ?? []).map((player) => player.name)
      const check = await checkFirstGameDeadline(names, startedAt.getTime(), { excludeGameId: gameId })
      const beforeMs = new Date(before.date as Date | string).getTime()
      const kept = check.until && beforeMs > leagueDayEnd(check.until)
        ? new Set((before.players ?? []).map((player) => player.name))
        : new Set<string>()
      const message = firstGameDeadlineMessage({ ...check, locked: check.locked.filter((name) => !kept.has(name)) })
      if (message) throw createError({ statusCode: 400, statusMessage: message })
    }
  }

  const updated = await Game.findOneAndUpdate(
    { gameId },
    { $set: update },
    { new: true, runValidators: true },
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
