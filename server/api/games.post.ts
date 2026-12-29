import { connectToDatabase } from '../utils/mongoose'
import { nextGameId } from '../utils/gameIds'
import { Game } from '../models/Game'
import { loadDecklistsByPlayer } from '../utils/decklists'
import { fetchArchidektDeck } from '../utils/archidekt'
import { getPlayerSession, isAdminUser } from '../utils/playerAuth'
import { assertFirstGameDeadline } from '../utils/firstGameDeadline'
import { formatPlayerName } from '~/utils/playerNames'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { parseGameStart } from '~/utils/timeZone'
import { MAX_RECORDED_PLAYERS, MIN_RECORDED_PLAYERS } from '~/utils/play'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const session = getPlayerSession(event)

  if (!session || !isAdminUser(config.admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const body = await readBody(event)

  const { date, time, players } = body as {
    /** The day the game started (YYYY-MM-DD, German time), or a full ISO moment. */
    date: string
    /** When it started, HH:MM German time. Older app builds send none: then noon. */
    time?: string
    players: { name: string; commander: string; placement: number; eliminations: number | null; commanderCasts: number | null }[]
  }

  if (!date || !Array.isArray(players)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid game data' })
  }
  if (players.length < MIN_RECORDED_PLAYERS || players.length > MAX_RECORDED_PLAYERS) {
    throw createError({ statusCode: 400, statusMessage: `A game needs ${MIN_RECORDED_PLAYERS} to ${MAX_RECORDED_PLAYERS} players.` })
  }
  // A game is dated by its start: one begun before midnight counts for that day.
  const startedAt = parseGameStart(date, time)
  if (!startedAt) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid game date' })
  }

  await connectToDatabase()

  const normalizedPlayers = players.map((player) => ({
    ...player,
    name: formatPlayerName(player.name),
    commander: player.commander.trim(),
  }))

  const uniquePlayerNames = [...new Set(normalizedPlayers.map((player) => player.name))]
  // After "First Game Until", only players who joined by then can play.
  await assertFirstGameDeadline(uniquePlayerNames, startedAt.getTime())
  const playerDeckMap = await loadDecklistsByPlayer(uniquePlayerNames)

  const fetchedDeckCache = new Map<string, Awaited<ReturnType<typeof fetchArchidektDeck>> | null>()

  const playersWithDecklists = await Promise.all(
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
        eliminations: player.eliminations ?? null,
        commanderCasts: player.commanderCasts ?? null,
        decklist,
      }
    }),
  )

  const gameId = await nextGameId()
  const game = await Game.create({
    gameId,
    date: startedAt,
    players: playersWithDecklists,
  })

  return { ok: true, gameId: game.gameId }
})
