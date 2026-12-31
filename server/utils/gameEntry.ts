import mongoose, { type ClientSession } from 'mongoose'
import { Game, type IGameComment } from '../models/Game'
import type { IPendingGamePlayer } from '../models/PendingGame'
import { fetchArchidektDeck } from './archidekt'
import { loadDecklistsByPlayer } from './decklists'
import { nextGameId } from './gameIds'
import { awardRecordedGame } from './gameUnlocks'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { normalizeGameComment } from '~/utils/gameComments'
import { MAX_RECORDED_PLAYERS, MIN_RECORDED_PLAYERS } from '~/utils/play'
import { formatPlayerName } from '~/utils/playerNames'
import { parseGameStart } from '~/utils/timeZone'

/** A game entered by hand, checked: what is saved for it, except the decklists. */
export interface GameEntry {
  date: Date
  players: IPendingGamePlayer[]
  comments: IGameComment[]
}

const badRequest = (statusMessage: string) => createError({ statusCode: 400, statusMessage })

function readCount(value: unknown, max: number, what: string): number | null {
  if (value === null || value === undefined || value === '') return null
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > max) throw badRequest(`Enter ${what} as a whole number.`)
  return value as number
}

/**
 * Reads a game sent by the entry form (components/games/GameEntryForm). Throws a
 * 400 that says what is wrong. `author` signs the comment.
 */
export function readGameEntry(body: unknown, author: string): GameEntry {
  const { date, time, players, comment } = (body ?? {}) as {
    /** The day the game started (YYYY-MM-DD, German time), or a full ISO moment. */
    date?: unknown
    /** When it started, HH:MM German time. Older app builds send none: then noon. */
    time?: unknown
    players?: unknown
    comment?: unknown
  }
  if (!date || !Array.isArray(players)) throw badRequest('Invalid game data')
  const count = players.length
  if (count < MIN_RECORDED_PLAYERS || count > MAX_RECORDED_PLAYERS) {
    throw badRequest(`A game needs ${MIN_RECORDED_PLAYERS} to ${MAX_RECORDED_PLAYERS} players.`)
  }
  // A game is dated by its start: one begun before midnight counts for that day.
  const startedAt = parseGameStart(date, time)
  if (!startedAt) throw badRequest('Invalid game date')

  const entries = players.map((raw) => {
    const player = (raw ?? {}) as Record<string, unknown>
    const name = typeof player.name === 'string' ? formatPlayerName(player.name) : ''
    const commander = typeof player.commander === 'string' ? player.commander.trim().slice(0, 300) : ''
    if (!name || !commander) throw badRequest('Every player needs a name and a commander.')
    if (!Number.isInteger(player.placement) || (player.placement as number) < 1 || (player.placement as number) > count) {
      throw badRequest('Enter a valid place for every player.')
    }
    return {
      name,
      commander,
      placement: player.placement as number,
      eliminations: readCount(player.eliminations, count - 1, 'the eliminations'),
      eliminatedBy: typeof player.eliminatedBy === 'string' && player.eliminatedBy.trim() ? formatPlayerName(player.eliminatedBy) : null,
      commanderCasts: readCount(player.commanderCasts, 99, 'how often a commander was cast'),
    }
  })

  const keys = new Set(entries.map((player) => normalizeDeckIdentityKey(player.name)))
  if (keys.size !== count) throw badRequest('Every player can only be in the game once.')

  let nextPlace = 1
  for (const place of [...new Set(entries.map((player) => player.placement))].sort((a, b) => a - b)) {
    if (place !== nextPlace) throw badRequest('Use consecutive places. Tied players share a place, such as 1, 1, 3.')
    nextPlace += entries.filter((player) => player.placement === place).length
  }

  for (const player of entries) {
    if (!player.eliminatedBy) continue
    const killer = entries.find((other) => normalizeDeckIdentityKey(other.name) === normalizeDeckIdentityKey(player.eliminatedBy!))
    if (!killer || killer === player) throw badRequest('A player can only be eliminated by another player of the game.')
    player.eliminatedBy = killer.name
  }
  // Once anyone's elimination is entered, everyone's count comes from who eliminated whom.
  if (entries.some((player) => player.eliminatedBy)) {
    for (const player of entries) player.eliminations = entries.filter((other) => other.eliminatedBy === player.name).length
  }

  const text = normalizeGameComment(comment)
  return {
    date: startedAt,
    players: entries,
    comments: text ? [{ author: formatPlayerName(author), text, createdAt: new Date() }] : [],
  }
}

/** Adds the decklist of each player's saved Archidekt deck, where there is one. */
export async function withDecklists<T extends { name: string, commander: string }>(players: T[]) {
  const decksByPlayer = await loadDecklistsByPlayer([...new Set(players.map((player) => player.name))])
  const fetched = new Map<string, Promise<Awaited<ReturnType<typeof fetchArchidektDeck>> | null>>()

  return Promise.all(players.map(async (player) => {
    const commanderKey = normalizeDeckIdentityKey(player.commander)
    const deckId = (decksByPlayer.get(player.name) ?? []).find((deck) =>
      deck.commanderNameKey === commanderKey || normalizeDeckIdentityKey(deck.commanderName) === commanderKey)?.archidektDeckId
    if (deckId && !fetched.has(deckId)) fetched.set(deckId, fetchArchidektDeck(deckId).catch(() => null))
    return { ...player, points: null, decklist: deckId ? await fetched.get(deckId)! : null }
  }))
}

/**
 * Saves an entered game as a league game and returns its ID. `claim` runs in the
 * same transaction, before the game is written: when it throws, no game is saved.
 */
export async function saveGameEntry(entry: GameEntry, claim?: (session: ClientSession) => Promise<void>) {
  // Fetched first: other sites must not hold the transaction open.
  const players = await withDecklists(entry.players)
  for (let attempt = 0; ; attempt++) {
    try {
      const gameId = await mongoose.connection.transaction(async (session) => {
        await claim?.(session)
        const gameId = await nextGameId(session)
        await Game.create([{
          gameId,
          date: entry.date,
          players,
          ...(entry.comments.length ? { comments: entry.comments } : {}),
        }], { session })
        return gameId
      })
      // Recorded: what the game brings in unlocks (server/utils/gameUnlocks).
      awardRecordedGame(gameId)
      return gameId
    } catch (error) {
      // Another game took the ID meanwhile: try the next one.
      if ((error as { code?: number }).code !== 11000 || attempt === 4) throw error
    }
  }
}
