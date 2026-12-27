import { createHash } from 'node:crypto'
import { Decklist } from '../models/Decklist'
import { Game } from '../models/Game'
import { Notification } from '../models/Notification'
import { Player } from '../models/Player'
import { Settings } from '../models/Settings'
import { StandingsSnapshot } from '../models/StandingsSnapshot'
import { filterGamesToScope, leagueScopeQuery, loadLeagueGameScope } from './leagueGames'
import { toPublicSettings } from './leagueSettingsDocument'
import { connectToDatabase } from './mongoose'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import {
  buildLeagueStandings, compareGamesChronological, computeLeagueState, type RawLeagueGame, type SavedCommanderTitle,
} from '~/utils/league/engine'
import { getResolvedLeagueSettings } from '~/utils/leagueSettings'
import { getPlacementLabel } from '~/utils/placements'

/** The standings as the pages show them (composables/useLeagueState), dormant players left out. */
async function currentStandings() {
  const [doc, scope, players, savedCommanderTitles] = await Promise.all([
    Settings.findOne({ key: 'league' }).lean(),
    loadLeagueGameScope(),
    Player.find({}).sort({ name: 1 }).select('name dormant').lean(),
    Decklist.find({ selectedTitle: { $exists: true, $nin: ['', null] } })
      .select('playerName playerNameKey commanderName commanderNameKey selectedTitle -_id').lean(),
  ])
  const games = await Game.find({ hidden: { $ne: true }, ...leagueScopeQuery(scope) }, { 'players.decklist': 0 })
    .sort({ gameId: 1 }).lean()
  const rawSettings = doc ? toPublicSettings(doc) : null

  const state = await computeLeagueState({
    // As JSON, the way the browser gets them.
    rawGames: JSON.parse(JSON.stringify(filterGamesToScope(games, scope))) as RawLeagueGame[],
    roster: players.map((player) => player.name),
    savedCommanderTitles: savedCommanderTitles as SavedCommanderTitle[],
    rawSettings,
  }, { yieldEvery: 5 })

  const dormant = players.filter((player) => player.dormant).map((player) => normalizeDeckIdentityKey(player.name)).sort()
  const ranks = buildLeagueStandings(state.players, rawSettings, {
    games: [...state.games].sort(compareGamesChronological),
    gameRecords: state.gameRecords,
  })
    .map((entry) => ({ playerKey: normalizeDeckIdentityKey(entry.name), gamesPlayed: entry.gamesPlayed }))
    .filter((entry) => !dormant.includes(entry.playerKey))
    .map((entry, index) => ({ ...entry, rank: index + 1 }))

  const { points, playerRating, seasons, demo } = getResolvedLeagueSettings(rawSettings)
  const basis = createHash('sha256')
    .update(JSON.stringify([points, playerRating, seasons, demo, dormant, useRuntimeConfig().app.buildId]))
    .digest('hex')
  return { basis, ranks }
}

/**
 * Compares the standings with the ones players last heard about and sends a missive to
 * everyone whose place changed. Only games move players: when settings, dormant players
 * or the app itself changed, the new standings are noted without a word.
 */
export async function announcePlacementChanges() {
  await connectToDatabase()
  const previous = await StandingsSnapshot.findOne({ key: 'league' }).lean()
  const { basis, ranks } = await currentStandings()
  const next = { basis, ranks: ranks.map(({ playerKey, rank }) => ({ playerKey, rank })), revision: (previous?.revision ?? 0) + 1 }

  if (!previous) {
    await StandingsSnapshot.updateOne({ key: 'league' }, { $setOnInsert: next }, { upsert: true })
    return
  }
  const before = new Map(previous.ranks.map((entry) => [entry.playerKey, entry.rank]))
  if (basis === previous.basis && ranks.length === before.size && ranks.every((entry) => before.get(entry.playerKey) === entry.rank)) return

  const written = await StandingsSnapshot.updateOne({ key: 'league', revision: previous.revision }, { $set: next })
  // Another app instance was first, and tells the players.
  if (!written.modifiedCount || basis !== previous.basis) return

  const sourceEventId = `placement:${next.revision}`
  const moved = ranks.filter((entry) => entry.gamesPlayed > 0 && before.has(entry.playerKey) && before.get(entry.playerKey) !== entry.rank)
  await Promise.all(moved.map(async ({ playerKey, rank }) => {
    const old = before.get(playerKey)!
    // Only the latest place counts: an unread missive about an earlier one is done with.
    await Notification.updateMany({ recipientKey: playerKey, type: 'placement.changed', readAt: null }, { $set: { readAt: new Date() } })
    await Notification.create({
      recipientKey: playerKey,
      sourceEventId,
      type: 'placement.changed',
      title: `You ${rank < old ? 'climbed' : 'dropped'} to ${getPlacementLabel(rank)} place`,
      message: `You were ${getPlacementLabel(old)} in the standings before the latest results.`,
      createdAt: new Date(),
    })
  }))
}
