import type { PlayerGameRecord, PlayerState, ProcessedGame } from '~/utils/league/engine'
import { calculatePlayerRatingValues, type PlayerRatingGame, type PlayerRatingPlayerState } from '~/composables/usePlayerRating'
import { calculateCommanderMMRChanges, getInitialCommanderMMR } from '~/composables/useCommanderMMR'
import { computeGamePoints } from '~/utils/placements'
import { countWinsAndDraws, placementShares } from '~/utils/winRate'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { leagueDayEnd, leagueYearOf } from '~/utils/timeZone'
import {
  buildLeagueSeasonRanges,
  getLeagueWindow,
  getResolvedLeagueSettings,
  hasActiveSeasons,
  type LeagueSeasonRange,
  type LeagueSettingsDocument,
} from '~/utils/leagueSettings'

/**
 * Projects the league to its end by playing out the games that are still to come.
 *
 * 1. Pace: how often the league has played so far (recent weeks count more) says how many
 *    games are left until the season and the league end.
 * 2. Games: every future game is a past pod drawn again, so who plays how often, with whom
 *    and with which commander follows what actually happened.
 * 3. Results: placements are drawn from each player's strength, learned from every game of
 *    the league (who finished ahead of whom), with older games fading out slowly.
 * 4. Standing: the played and simulated games go through the real player rating, so season
 *    averages, commander MMR and activity move the projection exactly like the league table.
 *
 * Repeating this gives the average final rating of every player and the spread around it.
 */

/**
 * Checked against the 2026 league: projections from 18 dates between March and November
 * compared with the final table. A strength per commander made the projection worse.
 */
export const PROJECTION_MODEL = {
  simulations: 150,
  /** Days after which a game counts half for the pace and the choice of future pods. */
  paceHalfLifeDays: 45,
  /** Days after which a game counts half for a player's strength. */
  strengthHalfLifeDays: 60,
  /** How far apart players are expected to be before any game is played (log-odds). */
  strengthPriorSd: 0.3,
  /** Pace is measured over at least this many days, so a busy first week is not extrapolated. */
  minimumPaceDays: 21,
}

const DAY_MS = 86_400_000

export interface ProjectionHorizon {
  /** End of the running season, when it ends before the league does. */
  season: LeagueSeasonRange | null
  leagueEndMs: number
  /** False when no league end is set (or the games shown are from another league): the year's end is used. */
  configured: boolean
}

export interface PlayerProjectionStage {
  rank: number
  rating: number
  /** Ranks between which the player finishes in 8 of 10 simulations. */
  rankLow: number
  rankHigh: number
  /** Games the player is expected to still play until this point. */
  remainingGames: number
}

export interface PlayerProjection {
  currentRating: number
  league: PlayerProjectionStage
  season: PlayerProjectionStage | null
  /** Expected average points in the games still to come (null when none are left). */
  expectedPoints: number | null
}

export interface LeagueProjection {
  horizon: ProjectionHorizon
  /** Expected number of league games still to be played. */
  remainingLeagueGames: number
  totalPlayers: number
  players: Record<string, PlayerProjection>
}

export interface LeagueProjectionInput {
  /** Chronological. */
  games: ProcessedGame[]
  gameRecords: Record<string, Record<string, PlayerGameRecord>>
  players: Record<string, PlayerState>
  settings?: LeagueSettingsDocument | null
  /** The moment to project from; defaults to the present. */
  now?: number
}

interface PastPod {
  timeMs: number
  entries: Array<{ name: string; commander: string; deckKey: string; placement: number }>
}

export async function buildLeagueProjection(
  input: LeagueProjectionInput,
  options: { /** Let the page breathe every N simulations (0 = never). */ yieldEvery?: number } = {},
): Promise<LeagueProjection | null> {
  const now = input.now ?? Date.now()
  const resolved = getResolvedLeagueSettings(input.settings)
  const pods = buildPastPods(input.games)
  if (pods.length === 0) return null

  const playerNames = Object.keys(input.players)
  const horizon = resolveHorizon(resolved, pods, now)
  const pace = measurePace(pods, resolved, horizon, now)
  const strength = fitStrengths(pods, now)
  // The same league state always gives the same projection.
  const random = createRandom(pods.length * 7919 + Math.floor(now / DAY_MS))

  const recordsByPlayer = Object.fromEntries(
    playerNames.map((name) => [name, Object.values(input.gameRecords[name] ?? {})]),
  )
  const deckMmr = new Map<string, number>()
  for (const game of input.games) {
    for (const player of game.players) {
      const record = input.gameRecords[player.name]?.[game.gameId]
      if (record) deckMmr.set(deckKey(record.playerName, record.commander), record.commanderMMRAfter)
    }
  }

  const rate = (
    records: Record<string, PlayerGameRecord[]>,
    recordMap: Record<string, Record<string, PlayerGameRecord>>,
    games: PlayerRatingGame[],
    at: number,
  ) => calculatePlayerRatingValues(buildRatingStates(playerNames, records), recordMap, games, input.settings, at)

  const currentRatings = rate(recordsByPlayer, input.gameRecords, input.games, now)

  const daysToLeagueEnd = Math.max(0, horizon.leagueEndMs - now) / DAY_MS
  const remainingLeagueGames = pace.gamesPerDay * daysToLeagueEnd
  const simulations = remainingLeagueGames > 0 ? PROJECTION_MODEL.simulations : 1
  const leagueTally = createTally(playerNames)
  const seasonTally = horizon.season ? createTally(playerNames) : null

  for (let run = 0; run < simulations; run++) {
    if (options.yieldEvery && run > 0 && run % options.yieldEvery === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
    const strengths = new Map([...strength].map(([key, estimate]) =>
      [key, estimate.mean + estimate.sd * randomNormal(random)] as const))
    const mmr = new Map(deckMmr)
    const games: PlayerRatingGame[] = [...input.games]
    const records = Object.fromEntries(playerNames.map((name) => [name, [...recordsByPlayer[name]]]))
    const recordMap = Object.fromEntries(playerNames.map((name) => [name, { ...input.gameRecords[name] }]))
    const added: Record<string, { games: number; points: number }> = {}
    let seasonRecorded = seasonTally === null

    const dates = Array.from(
      { length: randomPoisson(remainingLeagueGames, random) },
      () => now + random() * daysToLeagueEnd * DAY_MS,
    ).sort((a, b) => a - b)

    for (const [index, timeMs] of dates.entries()) {
      if (!seasonRecorded && timeMs > horizon.season!.endMs) {
        addToTally(seasonTally!, rate(records, recordMap, games, horizon.season!.endMs), added)
        seasonRecorded = true
      }

      const pod = pace.drawPod(random)
      const gameId = `projected-${index}`
      const placed = computeGamePoints(drawPlacements(pod, strengths, random))
      const shares = placementShares(placed)
      // Ids per seat: the same deck may sit in a pod twice.
      const mmrChanges = new Map(calculateCommanderMMRChanges(placed.map((entry, seat) => ({
        commanderId: `${entry.deckKey}::${seat}`,
        currentMMR: mmr.get(entry.deckKey) ?? getInitialCommanderMMR(),
        placement: entry.placement,
      }))).map((change) => [change.commanderId, change]))

      games.push({ gameId, date: new Date(timeMs), players: placed })
      for (const [seat, entry] of placed.entries()) {
        const change = mmrChanges.get(`${entry.deckKey}::${seat}`)
        const before = change?.oldMMR ?? getInitialCommanderMMR()
        const after = change?.newMMR ?? before
        const record: PlayerGameRecord = {
          gameId,
          playerName: entry.name,
          commander: entry.commander,
          placement: entry.placement,
          placementShare: shares.get(entry.placement) ?? 1,
          basePoints: entry.points,
          lPoints: entry.lPoints,
          finalPoints: entry.points,
          // Ratings inside a run are not replayed game by game: today's rating stands in.
          ratingBefore: currentRatings[entry.name] ?? 0,
          ratingAfter: currentRatings[entry.name] ?? 0,
          commanderMMRBefore: before,
          commanderMMRAfter: after,
          commanderMMRDelta: after - before,
          rankBefore: 0,
          rankAfter: 0,
          playerCount: placed.length,
        }
        mmr.set(entry.deckKey, after)
        ;(records[entry.name] ??= []).push(record)
        ;(recordMap[entry.name] ??= {})[gameId] = record
        const total = added[entry.name] ??= { games: 0, points: 0 }
        total.games++
        total.points += entry.points
      }
    }

    if (!seasonRecorded) addToTally(seasonTally!, rate(records, recordMap, games, horizon.season!.endMs), added)
    addToTally(leagueTally, rate(records, recordMap, games, Math.max(now, horizon.leagueEndMs)), added)
  }

  const leagueStages = summarizeTally(leagueTally)
  const seasonStages = seasonTally ? summarizeTally(seasonTally) : null

  return {
    horizon,
    remainingLeagueGames,
    totalPlayers: playerNames.length,
    players: Object.fromEntries(playerNames.map((name) => {
      const tally = leagueTally.get(name)!
      return [name, {
        currentRating: currentRatings[name] ?? 0,
        league: leagueStages[name],
        season: seasonStages?.[name] ?? null,
        expectedPoints: tally.games > 0 ? tally.points / tally.games : null,
      } satisfies PlayerProjection]
    })),
  }
}

// ─── Horizon and pace ─────────────────────────────────────────────────────────

function resolveHorizon(
  settings: ReturnType<typeof getResolvedLeagueSettings>,
  pods: PastPod[],
  now: number,
): ProjectionHorizon {
  const { startMs, endMs } = getLeagueWindow(settings.seasons)
  const lastGameMs = pods[pods.length - 1].timeMs
  // Demonstration mode shows the games of another league: its dates are not the configured ones.
  const configured = endMs !== null && lastGameMs <= endMs && (startMs === null || lastGameMs >= startMs)
  if (!configured) {
    return {
      season: null,
      // The end of the (German) year of the last game.
      leagueEndMs: leagueDayEnd(`${leagueYearOf(lastGameMs)}-12-31`),
      configured: false,
    }
  }

  const season = hasActiveSeasons(settings.seasons)
    ? buildLeagueSeasonRanges(settings.seasons).find((range) => now >= range.startMs && now <= range.endMs) ?? null
    : null
  return { season: season && season.endMs < endMs ? season : null, leagueEndMs: endMs, configured: true }
}

function measurePace(
  pods: PastPod[],
  settings: ReturnType<typeof getResolvedLeagueSettings>,
  horizon: ProjectionHorizon,
  now: number,
) {
  const leagueStartMs = horizon.configured ? getLeagueWindow(settings.seasons).startMs : null
  const startMs = Math.min(leagueStartMs ?? pods[0].timeMs, pods[0].timeMs)
  const observedDays = Math.max(PROJECTION_MODEL.minimumPaceDays, (now - startMs) / DAY_MS)
  const decay = Math.LN2 / PROJECTION_MODEL.paceHalfLifeDays

  let total = 0
  const cumulative = pods.map((pod) => (total += Math.exp(-decay * ageInDays(pod, now))))
  // Days fade at the same rate as games, so a steady pace comes out unchanged.
  const weightedDays = (1 - Math.exp(-decay * observedDays)) / decay

  return {
    gamesPerDay: total / weightedDays,
    drawPod(random: () => number) {
      const target = random() * total
      const index = cumulative.findIndex((value) => value >= target)
      return pods[index === -1 ? pods.length - 1 : index]
    },
  }
}

function buildPastPods(games: ProcessedGame[]): PastPod[] {
  return games
    .map((game) => ({
      timeMs: new Date(game.date).getTime(),
      entries: game.players.map((player) => ({
        name: player.name,
        commander: player.commander,
        deckKey: deckKey(player.name, player.commander),
        placement: player.placement,
      })),
    }))
    .filter((pod) => Number.isFinite(pod.timeMs) && pod.entries.length > 1)
    .sort((a, b) => a.timeMs - b.timeMs)
}

// ─── Player strength ──────────────────────────────────────────────────────────

/**
 * Strength of every player from who finished ahead of whom (Bradley-Terry with a prior at
 * the league average). Few games keep a player close to average with a wide uncertainty.
 */
function fitStrengths(pods: PastPod[], now: number) {
  const decay = Math.LN2 / PROJECTION_MODEL.strengthHalfLifeDays
  const priorPrecision = 1 / PROJECTION_MODEL.strengthPriorSd ** 2
  const pairs = pods.flatMap((pod) => {
    // A pod of n players holds n - 1 independent comparisons, not n(n - 1) / 2.
    const weight = Math.exp(-decay * ageInDays(pod, now)) * 2 / pod.entries.length
    return pod.entries.flatMap((left, index) => pod.entries.slice(index + 1)
      .filter((right) => right.name !== left.name)
      .map((right) => ({
        left: left.name,
        right: right.name,
        weight,
        result: left.placement === right.placement ? 0.5 : left.placement < right.placement ? 1 : 0,
      })))
  })

  const names = [...new Set(pods.flatMap((pod) => pod.entries.map((entry) => entry.name)))]
  const strength = new Map(names.map((name) => [name, { mean: 0, sd: PROJECTION_MODEL.strengthPriorSd }]))

  for (let iteration = 0; iteration < 40; iteration++) {
    const gradient = new Map(names.map((name) => [name, -strength.get(name)!.mean * priorPrecision]))
    const precision = new Map(names.map((name) => [name, priorPrecision]))
    for (const pair of pairs) {
      const expected = 1 / (1 + Math.exp(strength.get(pair.right)!.mean - strength.get(pair.left)!.mean))
      const surprise = pair.weight * (pair.result - expected)
      const information = pair.weight * expected * (1 - expected)
      gradient.set(pair.left, gradient.get(pair.left)! + surprise)
      gradient.set(pair.right, gradient.get(pair.right)! - surprise)
      precision.set(pair.left, precision.get(pair.left)! + information)
      precision.set(pair.right, precision.get(pair.right)! + information)
    }
    for (const name of names) {
      const current = strength.get(name)!
      // Half steps: players share games, so full steps could overshoot together.
      current.mean += 0.5 * gradient.get(name)! / precision.get(name)!
      current.sd = 1 / Math.sqrt(precision.get(name)!)
    }
  }

  return strength
}

/** Draws a finishing order in which A beats B with the odds given by their strengths. */
function drawPlacements(pod: PastPod, strengths: Map<string, number>, random: () => number) {
  return pod.entries
    .map((entry) => ({
      entry,
      // Gumbel noise turns strengths into exactly the pairwise odds they were fitted to.
      score: (strengths.get(entry.name) ?? 0) - Math.log(-Math.log(random() || 0.5)),
    }))
    .sort((a, b) => b.score - a.score)
    .map(({ entry }, index) => ({ ...entry, placement: index + 1 }))
}

// ─── Tallies ──────────────────────────────────────────────────────────────────

type Tally = Map<string, { ratings: number[]; ranks: number[]; games: number; points: number }>

function createTally(names: string[]): Tally {
  return new Map(names.map((name) => [name, { ratings: [], ranks: [], games: 0, points: 0 }]))
}

function addToTally(
  tally: Tally,
  ratings: Record<string, number>,
  added: Record<string, { games: number; points: number }>,
) {
  rankByRating(ratings).forEach((name, index) => {
    const entry = tally.get(name)
    if (!entry) return
    entry.ratings.push(ratings[name])
    entry.ranks.push(index + 1)
    entry.games += added[name]?.games ?? 0
    entry.points += added[name]?.points ?? 0
  })
}

function summarizeTally(tally: Tally): Record<string, PlayerProjectionStage> {
  const ratings = Object.fromEntries([...tally].map(([name, entry]) => [name, mean(entry.ratings)]))
  const order = rankByRating(ratings)
  return Object.fromEntries([...tally].map(([name, entry]) => {
    const rank = order.indexOf(name) + 1
    const ranks = [...entry.ranks].sort((a, b) => a - b)
    return [name, {
      rank,
      rating: ratings[name],
      rankLow: Math.min(rank, ranks[Math.floor((ranks.length - 1) * 0.1)] ?? rank),
      rankHigh: Math.max(rank, ranks[Math.ceil((ranks.length - 1) * 0.9)] ?? rank),
      remainingGames: entry.ranks.length > 0 ? entry.games / entry.ranks.length : 0,
    }]
  }))
}

/** Same order as the league table: rating, then name. */
function rankByRating(ratings: Record<string, number>) {
  return Object.keys(ratings).sort((a, b) => ratings[b] - ratings[a] || a.localeCompare(b))
}

function buildRatingStates(names: string[], records: Record<string, PlayerGameRecord[]>) {
  return Object.fromEntries(names.map((name) => {
    const list = records[name] ?? []
    const { wins, draws } = countWinsAndDraws(list)
    return [name, {
      name,
      gamesPlayed: list.length,
      baseWins: wins,
      draws,
      totalPoints: list.reduce((sum, record) => sum + record.finalPoints, 0),
    } satisfies PlayerRatingPlayerState]
  })) as Record<string, PlayerRatingPlayerState>
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function deckKey(playerName: string, commander: string) {
  return `${normalizeDeckIdentityKey(playerName)}_${normalizeDeckIdentityKey(commander)}`
}

function ageInDays(pod: PastPod, now: number) {
  return Math.max(0, now - pod.timeMs) / DAY_MS
}

function mean(values: number[]) {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
}

/** Small seeded generator (mulberry32). */
function createRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function randomNormal(random: () => number) {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
}

function randomPoisson(expected: number, random: () => number) {
  // Exponential waiting times: no underflow for long horizons.
  let count = 0
  for (let time = -Math.log(1 - random()); time < expected; time -= Math.log(1 - random())) count++
  return count
}
