import { Settings } from '../models/Settings'
import { toPublicSettings } from './leagueSettingsDocument'
import { getLeagueWindow, getResolvedLeagueSettings } from '~/utils/leagueSettings'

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
  const settings = getResolvedLeagueSettings(doc ? toPublicSettings(doc) : null)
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
