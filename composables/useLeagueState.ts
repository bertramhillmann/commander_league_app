import { computed, effectScope, markRaw, toRaw, type ComputedRef } from 'vue'
import type { NuxtApp } from '#app'
import {
  buildLeagueStandings,
  compareGamesChronological,
  type CommanderState,
  type CommanderTitleSelectionMap,
  type LeagueComputationResult,
  type LeagueSnapshotEntry,
  type LeagueStanding,
  type PlayerGameRecord,
  type PlayerState,
  type ProcessedGame,
  type RawLeagueGame,
  type SavedCommanderTitle,
} from '~/utils/league/engine'
import { runLeagueComputation } from '~/utils/league/runner'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { colorPenaltyPlayers } from '~/utils/commanderColors'
import { getResolvedLeagueSettings } from '~/utils/leagueSettings'
import { isLeagueOver, useColorCoverageOf } from '~/composables/usePlayerColorCoverage'

// The league engine lives in ~/utils/league/engine so it can run inside a Web Worker.
// Everything it exports stays importable from here.
export {
  buildLeagueStandings,
  compareGameIdsAscending,
  compareGamesChronological,
  compareGamesForDisplay,
  getCommanderId,
  getPlayerCommanderMetrics,
  getPlayerCommanderPerformanceEdgeMetrics,
  getPlayerCommanderRecords,
} from '~/utils/league/engine'
export type {
  CommanderState,
  CommanderTitleSelectionMap,
  LeagueSnapshotEntry,
  LeagueStanding,
  LPointModifierResult,
  PlayerCommanderMetrics,
  PlayerCommanderPerformanceEdgeMetrics,
  PlayerGameRecord,
  PlayerState,
  ProcessedGame,
  ProcessedGamePlayer,
  StandingsContext,
} from '~/utils/league/engine'

// ─── Shared state ─────────────────────────────────────────────────────────────

const useGamesState = () => useState<ProcessedGame[]>('league:games', () => [])
const usePlayersState = () => useState<Record<string, PlayerState>>('league:players', () => ({}))
const useCommandersState = () => useState<Record<string, CommanderState>>('league:commanders', () => ({}))
const useGameRecordsState = () =>
  useState<Record<string, Record<string, PlayerGameRecord>>>('league:gameRecords', () => ({}))
const useLeagueSnapshotsState = () =>
  useState<Record<string, Record<string, LeagueSnapshotEntry>>>('league:leagueSnapshots', () => ({}))
const useCommanderTitleSelectionsState = () =>
  useState<CommanderTitleSelectionMap>('league:commanderTitleSelections', () => ({}))
const useProgressState = () =>
  useState<{ current: number; total: number }>('league:progress', () => ({ current: 0, total: 0 }))
// Players an admin set dormant: their games still count, but they are not in the current league.
const useDormantPlayersState = () => useState<string[]>('league:dormantPlayers', () => [])
const useLoadedState = () => useState<boolean>('league:loaded', () => false)
const useLoadingState = () => useState<boolean>('league:loading', () => false)
const useErrorState = () => useState<string | null>('league:error', () => null)

let pendingLeagueInit: Promise<void> | null = null

// One computation per app instance instead of one per component that calls
// useLeagueState() (tooltips used to rebuild the full standings on every hover).
const sharedComputeds = new WeakMap<NuxtApp, {
  allLeagueRecords: ComputedRef<PlayerGameRecord[]>
  standings: ComputedRef<LeagueStanding[]>
  allStandings: ComputedRef<LeagueStanding[]>
  leagueEndStandings: ComputedRef<LeagueStanding[]>
  dormantKeys: ComputedRef<Set<string>>
}>()

// ─── Composable ───────────────────────────────────────────────────────────────

export function useLeagueState() {
  const nuxtApp = useNuxtApp()
  const games = useGamesState()
  const players = usePlayersState()
  const commanders = useCommandersState()
  const gameRecords = useGameRecordsState()
  const leagueSnapshots = useLeagueSnapshotsState()
  const commanderTitleSelections = useCommanderTitleSelectionsState()
  const dormantPlayers = useDormantPlayersState()
  const progress = useProgressState()
  const loaded = useLoadedState()
  const loading = useLoadingState()
  const error = useErrorState()
  const { rawSettings, init: initLeagueSettings } = useLeagueSettings()
  // Cached worker results are keyed by build so new scoring code never reuses them.
  const resultCacheVersion = import.meta.dev ? null : useRuntimeConfig().app.buildId ?? null

  function applyResult(result: LeagueComputationResult) {
    // The league state is only ever replaced as a whole, never mutated in place.
    // markRaw keeps Vue from wrapping thousands of nested records in reactive
    // proxies, so every computed that walks them runs at plain-object speed.
    games.value = markRaw(result.games)
    players.value = markRaw(result.players)
    commanders.value = markRaw(result.commanders)
    gameRecords.value = markRaw(result.gameRecords)
    leagueSnapshots.value = markRaw(result.leagueSnapshots)
    commanderTitleSelections.value = result.commanderTitleSelections
  }

  async function init(force = false) {
    // The league is computed in the browser (in a Web Worker) and never during SSR:
    // replaying every game per request is slow, and serializing the result into
    // each HTML payload made pages heavy to download and hydrate. Only the small
    // settings document is loaded on the server, so both renders use the same settings.
    if (import.meta.server) {
      await initLeagueSettings(force)
      return
    }
    if (loaded.value && !force) return
    // The server rendered without league data, so during hydration the state must stay
    // as rendered: the computation starts once hydration is done, and pages that
    // await init() in setup are not blocked (the data then arrives reactively).
    const hydrating = nuxtApp.isHydrating
    if (!pendingLeagueInit) {
      pendingLeagueInit = hydrating
        ? new Promise<void>((resolve) => nuxtApp.hooks.hookOnce('app:suspense:resolve', () => resolve()))
          .then(() => computeLeague(force))
        : computeLeague(force)
    }
    if (hydrating) return
    await pendingLeagueInit
  }

  function computeLeague(force: boolean) {
    return (async () => {
      loading.value = true
      error.value = null
      progress.value = { current: 0, total: 0 }

      try {
        const [rawGames, rosterEntries, savedCommanderTitles] = await Promise.all([
          $fetch<RawLeagueGame[]>('/api/games'),
          $fetch<{ name: string; dormant: boolean }[]>('/api/players', { query: { details: 1 } }),
          $fetch<SavedCommanderTitle[]>('/api/commander-titles').catch(() => []),
          initLeagueSettings(force),
        ])
        // Every player, dormant ones included: their old games are replayed like any other.
        const roster = rosterEntries.map((entry) => entry.name)

        const result = await runLeagueComputation(
          {
            rawGames,
            roster,
            savedCommanderTitles,
            // Plain clone: reactive proxies cannot be posted to a worker.
            rawSettings: rawSettings.value ? JSON.parse(JSON.stringify(toRaw(rawSettings.value))) : null,
          },
          {
            onProgress: (current, total) => {
              progress.value = { current, total }
            },
            cacheVersion: resultCacheVersion,
          },
        )

        applyResult(result)
        dormantPlayers.value = rosterEntries.filter((entry) => entry.dormant).map((entry) => entry.name)
        loaded.value = true
      } catch (e: any) {
        error.value = e.message ?? 'Failed to load league data'
      } finally {
        progress.value = { current: 0, total: 0 }
        loading.value = false
        pendingLeagueInit = null
      }
    })()
  }

  let shared = sharedComputeds.get(nuxtApp)
  if (!shared) {
    shared = effectScope(true).run(() => {
      const allLeagueRecords = computed(() => Object.values(gameRecords.value).flatMap((records) => Object.values(records)))
      const dormantKeys = computed(() => new Set<string>(dormantPlayers.value.map((name) => normalizeDeckIdentityKey(name))))
      const resolvedSettings = computed(() => getResolvedLeagueSettings(rawSettings.value))
      const standingsContext = computed(() => ({
        games: [...games.value].sort(compareGamesChronological),
        gameRecords: gameRecords.value,
      }))
      // The colour rule: players missing colours, with one counted commander at 0 per missing colour.
      const colorCoverage = useColorCoverageOf(gameRecords, resolvedSettings)
      const penalizedPlayers = computed(() => colorPenaltyPlayers(colorCoverage.value))
      // Ratings are computed over everyone who played (opponents give each game its context);
      // dormant players are only left out of what is shown, and the others ranked without them.
      // The colour rule only bites once the league is over.
      const rated = computed(() => buildLeagueStandings(
        players.value,
        rawSettings.value,
        standingsContext.value,
        isLeagueOver(resolvedSettings.value) ? { colorPenaltyPlayers: penalizedPlayers.value } : {},
      ))
      const activeOnly = (entries: LeagueStanding[]) => entries
        .filter((entry) => !dormantKeys.value.has(normalizeDeckIdentityKey(entry.name)))
        .map((entry, index) => ({ ...entry, rank: index + 1 }))
      const standings = computed(() => activeOnly(rated.value))
      const allStandings = computed(() => {
        const activeRanks = new Map(standings.value.map((entry) => [entry.name, entry.rank]))
        return rated.value.map((entry) => ({ ...entry, rank: activeRanks.get(entry.name) ?? 0 }))
      })
      // "At League's End": the table if the league ended right now, nothing projected.
      // Worked out only when something reads it.
      const leagueEndStandings = computed(() => activeOnly(buildLeagueStandings(
        players.value,
        rawSettings.value,
        standingsContext.value,
        { atLeagueEnd: true, colorPenaltyPlayers: penalizedPlayers.value },
      )))
      return { standings, allStandings, leagueEndStandings, dormantKeys, allLeagueRecords }
    })!
    sharedComputeds.set(nuxtApp, shared)
  }
  const { standings, allStandings, leagueEndStandings, dormantKeys, allLeagueRecords } = shared

  /** True for a player an admin set dormant: shown with their old games, but in no table. */
  function isDormant(playerName: string) {
    return dormantKeys.value.has(normalizeDeckIdentityKey(playerName))
  }

  async function refresh() {
    await init(true)
  }

  async function checkNewGames() {
    const lastGameId = games.value
      .map((game) => game.gameId)
      .filter((gameId) => /^G\d+$/.test(gameId))
      .sort((left, right) => Number(right.slice(1)) - Number(left.slice(1)))[0]

    // Do the cheap incremental database check first. Rebuilding remains the
    // safe path when additions are found: standings include sequential MMR
    // and cross-player rating context that must stay consistent.
    const newGames = await $fetch<any[]>('/api/games?afterId=' + encodeURIComponent(lastGameId ?? 'G0000'))
    if (newGames.length === 0) return 0

    await init(true)
    return newGames.length
  }

  return {
    games,
    players,
    commanders,
    gameRecords,
    allLeagueRecords,
    leagueSnapshots,
    commanderTitleSelections,
    /** The current league's players only: dormant players are left out and the rest ranked without them. */
    standings,
    /** Everyone with a rating, dormant players included (rank 0), for looking up one player. */
    allStandings,
    /**
     * The current league's table as if the league ended right now: no fallback MMR for
     * missing commanders, every started season under the minimum games at 0, and the
     * colour rule's penalty applied.
     */
    leagueEndStandings,
    dormantPlayers,
    isDormant,
    progress,
    loaded,
    loading,
    error,
    init,
    refresh,
    checkNewGames,
  }
}
