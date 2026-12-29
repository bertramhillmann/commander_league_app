import mongoose, { Schema, type Model } from 'mongoose'
import { MAX_RECORDED_PLAYERS, MIN_RECORDED_PLAYERS, type LiveTable, type PlayPlacement } from '../../utils/play'
import { formatPlayerName } from '../../utils/playerNames'
import { commanderIdentityName } from '../../utils/deckLinks'
import { Game } from '../models/Game'
import { nextGameId } from './gameIds'
import { connectToDatabase } from './mongoose'
import { finalPlayStats, summarizePlayTable, type LiveCard, type PlayTable } from './playTable'

type Snapshot = Omit<PlayTable, 'cards'> & { cards: Array<[string, LiveCard]> }

interface StoredGameState {
  _id: string
  playerKeys: string[]
  revision: number
  state: Snapshot
  summary: LiveTable
}

const stateSchema = new Schema<StoredGameState>({
  _id: { type: String, required: true },
  playerKeys: { type: [String], required: true, index: true },
  revision: { type: Number, required: true },
  state: { type: Schema.Types.Mixed, required: true },
  summary: { type: Schema.Types.Mixed, required: true },
}, { collection: 'runningGameStates', versionKey: false })

const RunningGameState: Model<StoredGameState> = mongoose.models.RunningGameState ?? mongoose.model<StoredGameState>('RunningGameState', stateSchema)

export class PlayStateError extends Error {}
export class CheckpointConflictError extends PlayStateError {}

export function savedPlaySummary(table: PlayTable) {
  return summarizePlayTable(table, { online: new Set(), spectators: 0 })
}

function storedState(table: PlayTable): StoredGameState {
  return {
    _id: table.id,
    playerKeys: table.players.map(player => player.key),
    revision: table.revision,
    state: { ...table, cards: [...table.cards] },
    summary: savedPlaySummary(table),
  }
}

export async function insertPlayCheckpoint(table: PlayTable) {
  await connectToDatabase()
  const { _id, ...checkpoint } = storedState(table)
  await RunningGameState.updateOne({ _id }, { $setOnInsert: checkpoint }, { upsert: true })
}

export async function savePlayCheckpoint(table: PlayTable) {
  await connectToDatabase()
  const { _id, state, summary, revision } = storedState(table)
  const updated = await RunningGameState.updateOne({ _id, revision: revision - 1 }, { $set: { state, summary, revision } })
  if (!updated.matchedCount) throw new CheckpointConflictError('The table changed on another connection. The latest saved turn is being restored.')
}

export async function loadPlayCheckpoint(id: string) {
  await connectToDatabase()
  const doc = await RunningGameState.findById(id).select('state').lean<Pick<StoredGameState, 'state'>>()
  if (!doc) return undefined
  // An open end step ran on a timer that is gone: the player on turn passes again.
  const table: PlayTable = { ...doc.state, cards: new Map(doc.state.cards), endStep: undefined }
  return table
}

// An admin throws a running game away: no result is recorded.
export async function deletePlayCheckpoint(id: string) {
  await connectToDatabase()
  await RunningGameState.deleteOne({ _id: id })
}

export async function listPlayCheckpoints(playerKey: string, admin: boolean) {
  await connectToDatabase()
  const docs = await RunningGameState.find(admin ? {} : { playerKeys: playerKey })
    .select('summary -_id').lean<Array<Pick<StoredGameState, 'summary'>>>()
  return docs.map(doc => doc.summary)
}

export async function findRecordedPlayGame(tableId: string) {
  await connectToDatabase()
  const game = await Game.findOne({ sourceTableId: tableId }).select('gameId').lean()
  return game?.gameId
}

export function validatePlacements(table: PlayTable, input: unknown): PlayPlacement[] {
  const count = table.players.length
  if (!Array.isArray(input) || input.length !== count) throw new PlayStateError('Enter a placement for every player.')
  const allowed = new Set(table.players.map(player => player.key))
  const results: PlayPlacement[] = []
  for (const entry of input) {
    if (!entry || !allowed.delete(entry.key) || !Number.isInteger(entry.placement) || entry.placement < 1 || entry.placement > count) {
      throw new PlayStateError('Enter a valid placement for every player.')
    }
    if (entry.eliminations !== null && (!Number.isInteger(entry.eliminations) || entry.eliminations < 0 || entry.eliminations >= count)) {
      throw new PlayStateError('Enter a valid number of eliminations or leave it empty.')
    }
    const eliminatedBy = entry.eliminatedBy ?? null
    if (eliminatedBy !== null && (typeof eliminatedBy !== 'string' || eliminatedBy === entry.key || !table.players.some(player => player.key === eliminatedBy))) {
      throw new PlayStateError('A player can only be eliminated by another player at the table.')
    }
    results.push({ key: entry.key, placement: entry.placement, eliminations: entry.eliminations, eliminatedBy })
  }
  // Once any elimination is drawn, everyone's count comes from who eliminated whom.
  if (results.some(result => result.eliminatedBy)) {
    for (const result of results) {
      result.eliminations = results.filter(other => other.eliminatedBy === result.key).length
    }
  }
  let nextPlace = 1
  for (const place of [...new Set(results.map(result => result.placement))].sort((a, b) => a - b)) {
    if (place !== nextPlace) throw new PlayStateError('Use consecutive places. Tied players share a place, such as 1, 1, 3.')
    nextPlace += results.filter(result => result.placement === place).length
  }
  return results
}

// Records the result and removes the running table; the new game's ID comes back. A table of
// fewer than MIN_RECORDED_PLAYERS (or more than MAX_RECORDED_PLAYERS) only ends: no game is
// written, and none comes back. League games have 3 to 5 players.
export async function recordFinishedPlayTable(table: PlayTable, input: unknown): Promise<string | undefined> {
  const results = new Map(validatePlacements(table, input).map(result => [result.key, result]))
  if (table.players.length < MIN_RECORDED_PLAYERS || table.players.length > MAX_RECORDED_PLAYERS) {
    await connectToDatabase()
    const removed = await RunningGameState.deleteOne({ _id: table.id, revision: table.revision })
    if (!removed.deletedCount) throw new CheckpointConflictError('The table changed on another connection. Review the latest saved turn before finishing.')
    return undefined
  }
  const casts = new Map<string, number>()
  const cards = [...table.cards.values(), ...table.players.flatMap(player => player.library)]
  for (const card of cards) {
    if (card.commander) casts.set(card.owner, (casts.get(card.owner) ?? 0) + (card.casts ?? 0))
  }
  const names = new Map(table.players.map(player => [player.key, formatPlayerName(player.name)]))
  const stats = finalPlayStats(table)
  const players = table.players.map(player => {
    const result = results.get(player.key)!
    const { commanders, ...own } = stats.players.get(player.key)!
    return {
      playStats: {
        ...own,
        commanders: commanders.map(({ damageTo, ...commander }) => ({
          ...commander, damageTo: damageTo.map(({ key, amount }) => ({ player: names.get(key)!, amount })),
        })),
      },
      // The commander, not the deck: a second deck ("Atraxa (2)") plays the same commander.
      name: names.get(player.key)!, commander: commanderIdentityName(player.commanderName),
      placement: result.placement, eliminations: result.eliminations,
      eliminatedBy: result.eliminatedBy ? names.get(result.eliminatedBy)! : null,
      points: null, decklist: null, commanderCasts: casts.get(player.key) ?? 0,
    }
  })

  await connectToDatabase()
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await mongoose.connection.transaction(async session => {
        const existing = await Game.findOne({ sourceTableId: table.id }).select('gameId').session(session).lean()
        if (existing) return existing.gameId
        const removed = await RunningGameState.deleteOne({ _id: table.id, revision: table.revision }, { session })
        if (!removed.deletedCount) throw new CheckpointConflictError('The table changed on another connection. Review the latest saved turn before finishing.')
        const gameId = await nextGameId(session)
        await Game.create([{
          gameId, sourceTableId: table.id, date: new Date(table.startedAt), players, playStats: stats.game,
          ...(table.finishVote?.comments?.length ? { comments: table.finishVote.comments } : {}),
        }], { session })
        return gameId
      })
    } catch (error) {
      if ((error as { code?: number }).code !== 11000 || attempt === 4) throw error
    }
  }
  throw new Error('Could not allocate a game ID')
}
