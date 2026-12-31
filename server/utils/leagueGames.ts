import { Decklist } from '../models/Decklist'
import { Game } from '../models/Game'
import { Player } from '../models/Player'
import { Settings } from '../models/Settings'
import { toPublicSettings } from './leagueSettingsDocument'
import type { LeagueComputationInput, RawLeagueGame, SavedCommanderTitle } from '~/utils/league/engine'
import { getLeagueWindow, getResolvedLeagueSettings } from '~/utils/leagueSettings'
import { leagueYearOf } from '~/utils/timeZone'

/**
 * Which games the league counts and shows:
 * - demo mode on: every game of the chosen league year, whatever the league window;
 * - otherwise: only games dated inside the league window (start to end date). Before a
 *   league starts and after it ends, games outside that window are left out. With no
 *   window set, every game counts.
 */
export type LeagueGameScope =
  | { kind: 'demo'; year: number }
  | { kind: 'window'; startMs: number | null; endMs: number | null }

export async function loadLeagueGameScope(): Promise<LeagueGameScope> {
  const doc = await Settings.findOne({ key: 'league' }).lean()
  return resolveLeagueGameScope(doc ? toPublicSettings(doc) : null)
}

function resolveLeagueGameScope(rawSettings: LeagueComputationInput['rawSettings']): LeagueGameScope {
  const settings = getResolvedLeagueSettings(rawSettings)
  if (settings.demo.enabled && settings.demo.year !== null) {
    return { kind: 'demo', year: settings.demo.year }
  }
  return { kind: 'window', ...getLeagueWindow(settings.seasons) }
}

/** The part of the scope MongoDB can filter. Some old games store their date as a string, so the window is applied by `filterGamesToScope`. */
export function leagueScopeQuery(scope: LeagueGameScope): Record<string, unknown> {
  return scope.kind === 'demo' ? { league: scope.year } : {}
}

export function filterGamesToScope<T extends { date?: unknown }>(games: T[], scope: LeagueGameScope): T[] {
  if (scope.kind === 'demo' || (scope.startMs === null && scope.endMs === null)) return games
  const { startMs, endMs } = scope
  return games.filter((game) => {
    const time = new Date(game.date as string | number | Date).getTime()
    if (!Number.isFinite(time)) return false
    return (startMs === null || time >= startMs) && (endMs === null || time <= endMs)
  })
}

/**
 * Whether something that is not a game (a trade, an opened booster) happened in the league's
 * time as the scope sees it: in demo mode, in the demo year (German time); otherwise inside the
 * league window. Used by the unlocks, so that only what happens in the league counts.
 */
export function isInLeagueScope(value: unknown, scope: LeagueGameScope) {
  if (value === null || value === undefined) return false
  const time = new Date(value as string | number | Date).getTime()
  if (!Number.isFinite(time)) return false
  if (scope.kind === 'demo') return leagueYearOf(time) === scope.year
  return (scope.startMs === null || time >= scope.startMs) && (scope.endMs === null || time <= scope.endMs)
}

/** What the browser replays the league from (composables/useLeagueState), for replaying it on the server. */
export async function loadLeagueInput() {
  const [doc, players, savedCommanderTitles] = await Promise.all([
    Settings.findOne({ key: 'league' }).lean(),
    Player.find({}).sort({ name: 1 }).select('name dormant').lean(),
    Decklist.find({ selectedTitle: { $exists: true, $nin: ['', null] } })
      .select('playerName playerNameKey commanderName commanderNameKey selectedTitle -_id').lean(),
  ])
  const rawSettings = doc ? toPublicSettings(doc) : null
  const scope = resolveLeagueGameScope(rawSettings)
  const games = await Game.find({ hidden: { $ne: true }, ...leagueScopeQuery(scope) }, { 'players.decklist': 0 })
    .sort({ gameId: 1 }).lean()

  const input: LeagueComputationInput = {
    // As JSON, the way the browser gets them.
    rawGames: JSON.parse(JSON.stringify(filterGamesToScope(games, scope))) as RawLeagueGame[],
    roster: players.map((player) => player.name),
    savedCommanderTitles: savedCommanderTitles as SavedCommanderTitle[],
    rawSettings,
  }
  return { input, players }
}
