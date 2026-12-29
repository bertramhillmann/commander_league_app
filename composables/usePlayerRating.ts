import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatAveragePoints } from '~/utils/averagePoints'
import { countWinsAndDraws, winRateOf } from '~/utils/winRate'
import {
  buildLeagueSeasonRanges,
  getResolvedLeagueSettings,
  getRuntimeLeagueSettings,
  hasActiveSeasons,
  leagueYearForDate,
  exceptedCommanderKeys,
  playerSeasonScore,
  ratingExceptionsFor,
  type LeagueSeasonRange,
  type LeagueSettingsDocument,
  type PlayerRatingConfig,
} from '~/utils/leagueSettings'

export type PlayerRatingSystemMode = 'composite'

export type PlayerRatingBreakdownKey =
  | 'recentPerformance'
  | 'allTimePerformance'
  | 'seasonPoints'
  | 'winRate'
  | 'commanderMMRContext'
  | 'averageCommanderMMR'
  | 'activityPoints'
  | 'clutch'
  | 'commanderDiversity'

export type RatingBreakdownEntry = {
  rawValue: number
  normalizedScore: number
  weight: number
  weightedContribution: number
}

export type PlayerRatingResult = {
  playerId: string
  playerName?: string
  system: PlayerRatingSystemMode
  rating: number
  provisional: boolean
  weightedScore: number
  breakdown: Record<PlayerRatingBreakdownKey, RatingBreakdownEntry>
}

export type PlayerRatingFactorDetail = {
  key: PlayerRatingBreakdownKey
  label: string
  description: string
  formula: string
  rawValue: number
  normalizedScore: number
  weight: number
  weightedContribution: number
  detailLines: string[]
  /** The factor's figures by name, as the detail lines show them (e.g. lastExpectedPlacement). */
  values: Record<string, number>
}

export type PlayerRatingSnapshot = {
  gameId: string
  date: string
  label: string
  system: PlayerRatingSystemMode
  commander: string
  placement: number
  rating: number
  weightedScore: number
  provisional: boolean
  gamesPlayed: number
  breakdown: Record<PlayerRatingBreakdownKey, RatingBreakdownEntry>
  factors: Record<PlayerRatingBreakdownKey, PlayerRatingFactorDetail>
}

export type PlayerRatingDetail = {
  playerName: string
  system: PlayerRatingSystemMode
  rating: number
  weightedScore: number
  provisional: boolean
  gamesPlayed: number
  minRating: number
  maxRating: number
  provisionalGames: number
  history: PlayerRatingSnapshot[]
  current: PlayerRatingSnapshot | null
}

export type PlayerRatingRecord = {
  gameId: string
  playerName: string
  commander: string
  placement: number
  /** Players who finished on this placement, this one included (1 = alone). */
  placementShare?: number
  basePoints: number
  finalPoints: number
  playerCount: number
  commanderMMRBefore: number
  commanderMMRAfter: number
  ratingBefore?: number
}

export type PlayerRatingPlayerState = {
  name: string
  gamesPlayed: number
  /** Outright wins; a shared 1st place is a draw. */
  baseWins: number
  /** Shared 1st places: neither wins nor losses, left out of the win rate. */
  draws?: number
  totalPoints: number
}

export type PlayerRatingGamePlayer = {
  name: string
  commander: string
  placement: number
}

export type PlayerRatingGame = {
  gameId: string
  date: string | Date
  players: PlayerRatingGamePlayer[]
}

export type CalculatePlayerRatingInput = {
  player: PlayerRatingPlayerState
  players: Record<string, PlayerRatingPlayerState>
  gameRecords: Record<string, Record<string, PlayerRatingRecord>>
  games: PlayerRatingGame[]
  settings?: LeagueSettingsDocument | null
}

type RatingGameContext = {
  ownRecord: PlayerRatingRecord
  opponents: PlayerRatingRecord[]
  adjustedBaselinePoints: number
  expectedPlacement: number
  /** The placement pod diff counts: the average of the places a tie shares (two players tied for 3rd of 4: 3.5). */
  effectivePlacement: number
  performanceDelta: number
  mmrGap: number
  averageOpponentCommanderMMR: number
  expectedPlayerPlacement: number
  playerPerformanceDelta: number
  playerRatingGap: number
  averageOpponentPlayerRating: number
}

type ScoreResult = {
  rawValue: number
  normalizedScore: number
}

type RatingComputation = {
  result: PlayerRatingResult
  factors: Record<PlayerRatingBreakdownKey, PlayerRatingFactorDetail>
}

const AVERAGE_COMMANDER_MMR_MIN = 0
const AVERAGE_COMMANDER_MMR_MAX = 3000
const AVERAGE_COMMANDER_MMR_LOGISTIC_STEEPNESS = 6
// The raw value of a factor that gives it a full score (100%); 0 gives none.
const RECENT_PERFORMANCE_MAX = 1.8
const ALL_TIME_PERFORMANCE_MAX = 1.7
const SEASON_POINTS_MAX = 1
/** Without configured seasons, the latest calendar year's average counts instead. */
const CALENDAR_SEASON_POINTS_MAX = 1.8
const CLUTCH_MAX = 2.5

export function normalizeScore(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return 0
  if (max <= min) return value >= max ? 100 : 0
  return clamp(((value - min) / (max - min)) * 100, 0, 100)
}

export function normalizeLogisticScore(value: number, min: number, max: number, steepness = 6) {
  if (!Number.isFinite(value)) return 0
  if (max <= min) return value >= max ? 100 : 0
  if (value <= min) return 0
  if (value >= max) return 100

  const midpoint = (min + max) / 2
  const scale = steepness / (max - min)
  const sigmoid = (input: number) => 1 / (1 + Math.exp(-scale * (input - midpoint)))
  const lowerBound = sigmoid(min)
  const upperBound = sigmoid(max)
  return clamp(((sigmoid(value) - lowerBound) / (upperBound - lowerBound)) * 100, 0, 100)
}

export function applyDiminishingReturns(value: number, factor: number) {
  if (!Number.isFinite(value) || value <= 0) return 0
  if (factor <= 0) return value
  return value / (1 + factor * value)
}

/**
 * Lookup tables derived from one games list. Every rating factor used to rebuild
 * these per player (and `games.find` per record), which made standings O(games²).
 * Each map mirrors the construction it replaces so duplicate ids resolve the same way.
 */
type RatingGameIndex = {
  /** `new Map(games.map(...))` semantics: last occurrence wins. */
  gamesById: Map<string, PlayerRatingGame>
  /** `games.find(...)` semantics: first occurrence wins. */
  firstGameById: Map<string, PlayerRatingGame>
  orderById: Map<string, number>
  timeById: Map<string, number | null>
  rawTimeById: Map<string, number>
  dateById: Map<string, Date>
}

type RatingComputationOptions = {
  resolved?: ReturnType<typeof getResolvedLeagueSettings>
  index?: RatingGameIndex
  seasons?: LeagueSeasonRange[]
  /** Only compute the final rating: skips zero-weight factors and factor detail text. */
  scoreOnly?: boolean
  /** Point in time used for "completed season" / "current season" decisions. */
  now?: number
} & PlayerRatingOptions

/** How ratings are worked out beyond the league settings. */
export type PlayerRatingOptions = {
  /**
   * The league as if it ended right now, nothing projected: missing commander slots
   * count 0 instead of the fallback MMR, and every started season (the running one
   * too) with fewer than the minimum games scores 0.
   */
  atLeagueEnd?: boolean
  /**
   * Players whose commanders miss colours of the five (the colour rule), with how many
   * colours they miss: as many of their lowest counted commanders contribute 0 to the
   * average commander MMR.
   */
  colorPenaltyPlayers?: ReadonlyMap<string, number>
}

const DAY_MS = 86_400_000

function buildRatingGameIndex(games: PlayerRatingGame[]): RatingGameIndex {
  const gamesById = new Map<string, PlayerRatingGame>()
  const firstGameById = new Map<string, PlayerRatingGame>()
  const orderById = new Map<string, number>()
  const timeById = new Map<string, number | null>()
  const rawTimeById = new Map<string, number>()
  const dateById = new Map<string, Date>()

  games.forEach((game, index) => {
    const date = new Date(game.date)
    const timestamp = date.getTime()
    gamesById.set(game.gameId, game)
    if (!firstGameById.has(game.gameId)) firstGameById.set(game.gameId, game)
    orderById.set(game.gameId, index)
    timeById.set(game.gameId, Number.isNaN(timestamp) ? null : timestamp)
    rawTimeById.set(game.gameId, timestamp)
    dateById.set(game.gameId, date)
  })

  return { gamesById, firstGameById, orderById, timeById, rawTimeById, dateById }
}

function getActiveSeasons(settings: ReturnType<typeof getResolvedLeagueSettings>) {
  return hasActiveSeasons(settings.seasons)
    ? buildLeagueSeasonRanges(settings.seasons)
    : []
}

export function calculatePlayerRating(input: CalculatePlayerRatingInput): PlayerRatingResult {
  return buildPlayerRatingComputation(input).result
}

/**
 * Ratings for every player against one shared games list. Equivalent to
 * `calculatePlayerRatings(...)[name].rating`, but shares lookup tables between players.
 */
export function calculatePlayerRatingValues(
  players: Record<string, PlayerRatingPlayerState>,
  gameRecords: Record<string, Record<string, PlayerRatingRecord>>,
  games: PlayerRatingGame[],
  settings?: LeagueSettingsDocument | null,
  /** Point in time the ratings are for; defaults to the present. */
  now?: number,
  ratingOptions: PlayerRatingOptions = {},
): Record<string, number> {
  const resolved = getResolvedLeagueSettings(settings)
  const options: RatingComputationOptions = {
    ...ratingOptions,
    resolved,
    index: buildRatingGameIndex(games),
    seasons: getActiveSeasons(resolved),
    scoreOnly: true,
    now,
  }

  return Object.fromEntries(Object.values(players).map((player) => [
    player.name,
    buildPlayerRatingComputation({ player, players, gameRecords, games, settings }, options).result.rating,
  ]))
}

// Rating details are requested by several components for the same player and state
// (sidebar, profile, game analysis). League state objects are replaced on every
// recompute, so caching by their identity never serves stale data.
const ratingDetailCache = new WeakMap<object, WeakMap<object, Map<string, PlayerRatingDetail>>>()
const NO_SETTINGS_KEY = {}

function getRatingDetailCacheBucket(input: CalculatePlayerRatingInput) {
  const settingsKey = (input.settings ?? getRuntimeLeagueSettings() ?? NO_SETTINGS_KEY) as object
  let bySettings = ratingDetailCache.get(input.gameRecords)
  if (!bySettings) {
    bySettings = new WeakMap()
    ratingDetailCache.set(input.gameRecords, bySettings)
  }
  let bucket = bySettings.get(settingsKey)
  if (!bucket) {
    bucket = new Map()
    bySettings.set(settingsKey, bucket)
  }
  return bucket
}

export function buildPlayerRatingDetail(input: CalculatePlayerRatingInput): PlayerRatingDetail {
  const bucket = getRatingDetailCacheBucket(input)
  const cacheKey = [
    input.player.name,
    input.player.gamesPlayed,
    input.player.baseWins,
    input.games.length,
    input.games[0]?.gameId ?? '',
    input.games.at(-1)?.gameId ?? '',
    Math.floor(Date.now() / 3_600_000),
  ].join('|')
  const cached = bucket.get(cacheKey)
  if (cached) return cached

  const detail = computePlayerRatingDetail(input)
  bucket.set(cacheKey, detail)
  return detail
}

function computePlayerRatingDetail(input: CalculatePlayerRatingInput): PlayerRatingDetail {
  const settings = getResolvedLeagueSettings(input.settings)
  const seasons = getActiveSeasons(settings)
  const now = Date.now()
  const fullIndex = buildRatingGameIndex(input.games)
  const computation = buildPlayerRatingComputation(input, { resolved: settings, index: fullIndex, seasons, now })
  const records = getOrderedPlayerRecords(input.player.name, input.gameRecords, input.games, fullIndex.orderById)
  const gamesById = fullIndex.gamesById
  const includedGameIds = new Set<string>()
  const partialOwnRecords: Record<string, PlayerRatingRecord> = {}
  const history = records.map((record, index) => {
    const includedRecords = records.slice(0, index + 1)
    includedGameIds.add(record.gameId)
    partialOwnRecords[record.gameId] = record
    // Only the player's own records need trimming: every other record the rating
    // reads belongs to a pod of an included game, so it is present either way.
    const partialGameRecords = { ...input.gameRecords, [input.player.name]: { ...partialOwnRecords } }
    const partialGames = input.games.filter((game) => includedGameIds.has(game.gameId))
    const partialPlayer = buildPartialPlayer(input.player, includedRecords)
    const gameDate = gamesById.get(record.gameId)?.date
    const isLatest = index === records.length - 1
    const partialComputation = buildPlayerRatingComputation({
      ...input,
      player: partialPlayer,
      gameRecords: partialGameRecords,
      games: partialGames,
    }, {
      resolved: settings,
      seasons,
      // Each snapshot is evaluated as of its own game day, so seasons that only ended
      // later do not retroactively change older points. The latest snapshot is the
      // current rating and keeps using the present.
      now: isLatest ? now : getSnapshotReferenceTime(gameDate, now),
    })
    const date = formatSnapshotDate(gameDate)

    return {
      gameId: record.gameId,
      date,
      label: date,
      commander: record.commander,
      placement: record.placement,
      system: partialComputation.result.system,
      rating: partialComputation.result.rating,
      weightedScore: partialComputation.result.weightedScore,
      provisional: partialComputation.result.provisional,
      gamesPlayed: partialPlayer.gamesPlayed,
      breakdown: partialComputation.result.breakdown,
      factors: partialComputation.factors,
    } satisfies PlayerRatingSnapshot
  })

  return {
    playerName: input.player.name,
    system: computation.result.system,
    rating: computation.result.rating,
    weightedScore: computation.result.weightedScore,
    provisional: computation.result.provisional,
    gamesPlayed: input.player.gamesPlayed,
    minRating: settings.playerRating.minRating,
    maxRating: settings.playerRating.maxRating,
    provisionalGames: settings.playerRating.provisionalGames,
    history,
    current: history.at(-1) ?? buildFallbackSnapshot(computation),
  }
}

function buildPlayerRatingComputation(
  input: CalculatePlayerRatingInput,
  options: RatingComputationOptions = {},
): RatingComputation {
  const settings = options.resolved ?? getResolvedLeagueSettings(input.settings)
  const config = settings.playerRating
  const index = options.index ?? buildRatingGameIndex(input.games)
  const seasons = options.seasons ?? getActiveSeasons(settings)
  const now = options.now ?? Date.now()
  const records = getOrderedPlayerRecords(input.player.name, input.gameRecords, input.games, index.orderById)
  const gamesById = index.gamesById
  const weights = config.weights
  const needs = (weight: number) => !options.scoreOnly || weight !== 0
  const seasonCache = { index, seasons, now, endsNow: options.atLeagueEnd, playerName: input.player.name }
  const averageCommanderMMRFor = () => calculateAverageCommanderMMRScore(
    records,
    config.topCommandersForAverageMmr,
    config.minimumGamesForAverageCommanderMmr,
    options.atLeagueEnd ? 0 : config.missingCommanderMmr,
    config.usePeakCommanderMmrForAverage,
    calculateCommanderSlotReduction(records, input.games, settings, { index, seasons }),
    options.colorPenaltyPlayers?.get(input.player.name) ?? 0,
    ratingExceptionsFor(settings, input.player.name).commanders,
  )
  const needsContexts = needs(weights.recentPerformance)
    || needs(weights.allTimePerformance)
    || needs(weights.commanderMMRContext)
    || needs(weights.clutch)
  const gameContexts = needsContexts
    ? buildGameContexts(input.player.name, input.gameRecords, input.games, config, index, records)
    : []

  if (options.scoreOnly) {
    return buildScoreOnlyComputation(input, settings, weights, [
      [weights.recentPerformance, () => calculateRecentPerformanceScore(records, gameContexts, settings, gamesById, now, seasons)],
      [weights.allTimePerformance, () => calculateAllTimePerformanceScore(records, gameContexts)],
      [weights.seasonPoints, () => calculateSeasonPointsScore(records, input.games, settings, seasonCache)],
      [weights.winRate, () => calculateWinRateScore(input.player)],
      [weights.commanderMMRContext, () => calculateCommanderMMRContextScore(gameContexts)],
      [weights.averageCommanderMMR, averageCommanderMMRFor],
      [weights.commanderPoints, () => calculateActivityPointsScore(records, input.games, settings, { index, seasons, now, playerName: input.player.name })],
      [weights.clutch, () => calculateClutchScore(gameContexts)],
      [weights.commanderDiversity, () => calculateCommanderDiversityScore(records)],
    ])
  }

  const recentPerformance = calculateRecentPerformanceScore(records, gameContexts, settings, gamesById, now, seasons)
  const allTimePerformance = calculateAllTimePerformanceScore(records, gameContexts)
  const seasonPoints = calculateSeasonPointsScore(records, input.games, settings, seasonCache)
  const winRate = calculateWinRateScore(input.player)
  const commanderMMRContext = calculateCommanderMMRContextScore(gameContexts)
  const averageCommanderMMR = averageCommanderMMRFor()
  const activityPoints = calculateActivityPointsScore(records, input.games, settings, { index, seasons, now, playerName: input.player.name })
  const clutch = calculateClutchScore(gameContexts)
  const commanderDiversity = calculateCommanderDiversityScore(records)

  const breakdown = {
    recentPerformance: buildBreakdownEntry(recentPerformance.rawValue, recentPerformance.normalizedScore, weights.recentPerformance),
    allTimePerformance: buildBreakdownEntry(allTimePerformance.rawValue, allTimePerformance.normalizedScore, weights.allTimePerformance),
    seasonPoints: buildBreakdownEntry(seasonPoints.rawValue, seasonPoints.normalizedScore, weights.seasonPoints),
    winRate: buildBreakdownEntry(winRate.rawValue, winRate.normalizedScore, weights.winRate),
    commanderMMRContext: buildBreakdownEntry(commanderMMRContext.rawValue, commanderMMRContext.normalizedScore, weights.commanderMMRContext),
    averageCommanderMMR: buildBreakdownEntry(averageCommanderMMR.rawValue, averageCommanderMMR.normalizedScore, weights.averageCommanderMMR),
    activityPoints: buildBreakdownEntry(activityPoints.rawValue, activityPoints.normalizedScore, weights.commanderPoints),
    clutch: buildBreakdownEntry(clutch.rawValue, clutch.normalizedScore, weights.clutch),
    commanderDiversity: buildBreakdownEntry(commanderDiversity.rawValue, commanderDiversity.normalizedScore, weights.commanderDiversity),
  } satisfies PlayerRatingResult['breakdown']

  const totalWeight = Object.values(weights).reduce((sum, weight) => sum + weight, 0) || 1
  // Not rounded: players shown with the same rating (2100) are still ranked by the exact
  // value before the tiebreakers (season points …) decide.
  const exactContributions: Array<[ScoreResult, number]> = [
    [recentPerformance, weights.recentPerformance],
    [allTimePerformance, weights.allTimePerformance],
    [seasonPoints, weights.seasonPoints],
    [winRate, weights.winRate],
    [commanderMMRContext, weights.commanderMMRContext],
    [averageCommanderMMR, weights.averageCommanderMMR],
    [activityPoints, weights.commanderPoints],
    [clutch, weights.clutch],
    [commanderDiversity, weights.commanderDiversity],
  ]
  const weightedScore = exactContributions.reduce((sum, [factor, weight]) => sum + exactContribution(factor, weight), 0) / totalWeight
  const ratingSpan = Math.max(0, config.maxRating - config.minRating)
  const rating = config.minRating + (clamp(weightedScore, 0, 100) / 100) * ratingSpan
  const factors = buildFactorDetails(
    input.player,
    breakdown,
    {
      recentPerformance,
      allTimePerformance,
      seasonPoints,
      winRate,
      commanderMMRContext,
      averageCommanderMMR,
      activityPoints,
      clutch,
      commanderDiversity,
    },
  )

  return {
    result: {
      playerId: input.player.name,
      playerName: input.player.name,
      system: 'composite',
      rating,
      provisional: input.player.gamesPlayed < config.provisionalGames,
      weightedScore: clamp(weightedScore, 0, 100),
      breakdown,
    },
    factors,
  }
}

/**
 * Mirrors the rating arithmetic of the full computation. Factors with weight 0
 * contribute exactly 0 to the weighted sum, so they are skipped entirely.
 */
function buildScoreOnlyComputation(
  input: CalculatePlayerRatingInput,
  settings: ReturnType<typeof getResolvedLeagueSettings>,
  weights: PlayerRatingConfig['weights'],
  factors: Array<[number, () => ScoreResult]>,
): RatingComputation {
  const config = settings.playerRating
  let weightedSum = 0
  for (const [weight, calculate] of factors) {
    if (weight === 0) continue
    weightedSum += exactContribution(calculate(), weight)
  }

  const totalWeight = Object.values(weights).reduce((sum, weight) => sum + weight, 0) || 1
  // Unrounded, as in the full computation.
  const weightedScore = weightedSum / totalWeight
  const ratingSpan = Math.max(0, config.maxRating - config.minRating)
  const rating = config.minRating + (clamp(weightedScore, 0, 100) / 100) * ratingSpan

  return {
    result: {
      playerId: input.player.name,
      playerName: input.player.name,
      system: 'composite',
      rating,
      provisional: input.player.gamesPlayed < config.provisionalGames,
      weightedScore: clamp(weightedScore, 0, 100),
      // Score-only callers read the rating alone; share one placeholder breakdown.
      breakdown: (scoreOnlyPlaceholders ??= { breakdown: createZeroBreakdown(), factors: createZeroFactorDetails() }).breakdown,
    },
    factors: scoreOnlyPlaceholders.factors,
  }
}

let scoreOnlyPlaceholders: {
  breakdown: Record<PlayerRatingBreakdownKey, RatingBreakdownEntry>
  factors: Record<PlayerRatingBreakdownKey, PlayerRatingFactorDetail>
} | null = null

function getSnapshotReferenceTime(gameDate: string | Date | undefined, fallback: number) {
  if (!gameDate) return fallback
  const timestamp = new Date(gameDate).getTime()
  // End of the game's day, so a season that ends that day still counts as running.
  return Number.isNaN(timestamp) ? fallback : timestamp + DAY_MS - 1
}

/** What decides between players with the same rating, in this order. */
export type PlayerRatingTiebreak = {
  /** Average season points (the Season Points factor's raw value). */
  seasonPoints: number
  /** Average commander MMR (the Average Commander MMR factor's raw value). */
  averageCommanderMmr: number
  /** Win rate, draws left out. */
  winRate: number
}

/**
 * Tiebreakers for players whose ratings are equal: average season points first,
 * then average commander MMR, then win rate. Only worked out for the names given.
 */
export function calculatePlayerRatingTiebreakers(
  names: string[],
  players: Record<string, PlayerRatingPlayerState>,
  gameRecords: Record<string, Record<string, PlayerRatingRecord>>,
  games: PlayerRatingGame[],
  settings?: LeagueSettingsDocument | null,
  now?: number,
  ratingOptions: PlayerRatingOptions = {},
): Record<string, PlayerRatingTiebreak> {
  if (names.length === 0) return {}
  const resolved = getResolvedLeagueSettings(settings)
  const config = resolved.playerRating
  const index = buildRatingGameIndex(games)
  const seasons = getActiveSeasons(resolved)
  return Object.fromEntries(names.map((name) => {
    const player = players[name] ?? { name, gamesPlayed: 0, baseWins: 0, totalPoints: 0 }
    const records = getOrderedPlayerRecords(name, gameRecords, games, index.orderById)
    return [name, {
      seasonPoints: calculateSeasonPointsScore(records, games, resolved, { index, seasons, now, endsNow: ratingOptions.atLeagueEnd, playerName: name }).rawValue,
      averageCommanderMmr: calculateAverageCommanderMMRScore(
        records,
        config.topCommandersForAverageMmr,
        config.minimumGamesForAverageCommanderMmr,
        ratingOptions.atLeagueEnd ? 0 : config.missingCommanderMmr,
        config.usePeakCommanderMmrForAverage,
        calculateCommanderSlotReduction(records, games, resolved, { index, seasons }),
        ratingOptions.colorPenaltyPlayers?.get(name) ?? 0,
        ratingExceptionsFor(resolved, name).commanders,
      ).rawValue,
      winRate: calculateWinRateScore(player).rawValue,
    } satisfies PlayerRatingTiebreak]
  }))
}

/** Negative when a ranks ahead of b. Missing tiebreakers decide nothing. */
export function comparePlayerRatingTiebreaks(a?: PlayerRatingTiebreak, b?: PlayerRatingTiebreak) {
  if (!a || !b) return 0
  return (b.seasonPoints - a.seasonPoints)
    || (b.averageCommanderMmr - a.averageCommanderMmr)
    || (b.winRate - a.winRate)
}

export function calculatePlayerRatings(
  players: Record<string, PlayerRatingPlayerState>,
  gameRecords: Record<string, Record<string, PlayerRatingRecord>>,
  games: PlayerRatingGame[],
  settings?: LeagueSettingsDocument | null,
  ratingOptions: PlayerRatingOptions = {},
) {
  const resolved = getResolvedLeagueSettings(settings)
  const options: RatingComputationOptions = {
    ...ratingOptions,
    resolved,
    index: buildRatingGameIndex(games),
    seasons: getActiveSeasons(resolved),
  }

  return Object.fromEntries(
    Object.values(players).map((player) => [
      player.name,
      buildPlayerRatingComputation({ player, players, gameRecords, games, settings }, options).result,
    ]),
  ) as Record<string, PlayerRatingResult>
}

export function calculateRecentPerformanceScore(
  records: PlayerRatingRecord[],
  gameContexts: RatingGameContext[],
  settings: ReturnType<typeof getResolvedLeagueSettings>,
  gamesById: Map<string, PlayerRatingGame>,
  now = Date.now(),
  seasons?: LeagueSeasonRange[],
) {
  const adjustedPoints = gameContexts.map((context) => context.adjustedBaselinePoints)
  const last10Average = average(adjustedPoints.slice(-10))
  const last25Average = average(adjustedPoints.slice(-25))
  const currentSeason = getCurrentSeasonRange(settings, now, seasons)
  const currentSeasonYear = currentSeason ? null : getCurrentSeasonYear(gamesById)
  const contextByGameId = new Map<string, RatingGameContext>()
  for (const context of gameContexts) {
    if (!contextByGameId.has(context.ownRecord.gameId)) contextByGameId.set(context.ownRecord.gameId, context)
  }
  const seasonAverage = average(
    records
      .filter((record) => {
        const game = gamesById.get(record.gameId)
        if (!game) return false
        const timestamp = new Date(game.date).getTime()
        if (Number.isNaN(timestamp)) return false
        if (currentSeason) {
          return timestamp >= currentSeason.startMs && timestamp <= currentSeason.endMs
        }
        return currentSeasonYear !== null && leagueYearForDate(timestamp) === currentSeasonYear
      })
      .map((record) => {
        const context = contextByGameId.get(record.gameId)
        return context?.adjustedBaselinePoints ?? record.basePoints
      }),
  )
  const rawValue = last10Average * 0.3 + last25Average * 0.6 + seasonAverage * 0.1
  return {
    rawValue,
    normalizedScore: normalizeScore(rawValue, 0, RECENT_PERFORMANCE_MAX),
    last10Average: round3(last10Average),
    last25Average: round3(last25Average),
    seasonAverage: round3(seasonAverage),
  }
}

export function calculateAllTimePerformanceScore(
  records: PlayerRatingRecord[],
  gameContexts: RatingGameContext[],
) {
  const adjustedAverage = average(gameContexts.map((context) => context.adjustedBaselinePoints))
  const confidenceMultiplier = Math.min(1, records.length / 20)
  const rawValue = adjustedAverage * confidenceMultiplier
  return {
    rawValue,
    normalizedScore: normalizeScore(rawValue, 0, ALL_TIME_PERFORMANCE_MAX),
    adjustedAverage: round3(adjustedAverage),
    confidenceMultiplier: round3(confidenceMultiplier),
  }
}

type RatingFactorCache = {
  index?: RatingGameIndex
  seasons?: LeagueSeasonRange[]
  now?: number
  /** The running season counts as over (the "At League's End" view). */
  endsNow?: boolean
  /** Whose records these are, for their exceptions; else the records' own player name. */
  playerName?: string
}

/** Season numbers (1 = Season 1) an admin lets count for the player of these records. */
function exceptedSeasonNumbers(
  records: PlayerRatingRecord[],
  settings: ReturnType<typeof getResolvedLeagueSettings>,
  cache: RatingFactorCache,
) {
  const playerName = cache.playerName ?? records[0]?.playerName ?? ''
  return new Set(playerName ? ratingExceptionsFor(settings, playerName).seasons : [])
}

export function calculateSeasonPointsScore(
  records: PlayerRatingRecord[],
  games: PlayerRatingGame[],
  settings: ReturnType<typeof getResolvedLeagueSettings>,
  cache: RatingFactorCache = {},
) {
  const index = cache.index ?? buildRatingGameIndex(games)
  const gameTimeById = index.timeById
  const configuredSeasons = cache.seasons ?? getActiveSeasons(settings)

  if (configuredSeasons.length > 0) {
    const now = cache.now ?? Date.now()
    const timedRecords = records.flatMap((record) => {
      const timestamp = gameTimeById.get(record.gameId)
      return timestamp === null || timestamp === undefined ? [] : [{ timestamp, points: record.finalPoints }]
    })
    const firstGameMs = timedRecords.length > 0
      ? Math.min(...timedRecords.map((record) => record.timestamp))
      : null
    const excepted = exceptedSeasonNumbers(records, settings, cache)
    // A finished season below the minimum games scores 0 and still counts, unless an admin excepted it.
    const seasonAverages = configuredSeasons.flatMap((season) => {
      const score = playerSeasonScore(
        timedRecords
          .filter((record) => record.timestamp >= season.startMs && record.timestamp <= season.endMs)
          .map((record) => record.points),
        season,
        now,
        firstGameMs,
        cache.endsNow,
        excepted.has(season.index + 1),
      )
      return score === null ? [] : [score]
    })
    const rawValue = average(seasonAverages)

    return {
      rawValue,
      normalizedScore: normalizeScore(rawValue, 0, SEASON_POINTS_MAX),
      seasonAverage: round3(rawValue),
      playedSeasons: seasonAverages.length,
      configuredSeasons: configuredSeasons.length,
      usesConfiguredSeasons: 1,
    }
  }

  const currentSeasonYear = getCurrentSeasonYear(index.gamesById)
  const currentSeasonRecords = records.filter((record) => {
    if (currentSeasonYear === null) return false
    const timestamp = gameTimeById.get(record.gameId)
    if (timestamp === null || timestamp === undefined) return false
    return leagueYearForDate(timestamp) === currentSeasonYear
  })
  const rawValue = currentSeasonRecords.length > 0
    ? currentSeasonRecords.reduce((sum, record) => sum + record.finalPoints, 0) / currentSeasonRecords.length
    : 0

  return {
    rawValue,
    normalizedScore: normalizeScore(rawValue, 0, CALENDAR_SEASON_POINTS_MAX),
    seasonAverage: round3(rawValue),
    playedSeasons: currentSeasonYear === null ? 0 : 1,
    configuredSeasons: 0,
    usesConfiguredSeasons: 0,
  }
}

/** A draw (shared 1st place) is neither a win nor a loss: it is left out of the win rate. */
export function calculateWinRateScore(player: PlayerRatingPlayerState) {
  const rawValue = winRateOf(player)
  return {
    rawValue,
    normalizedScore: normalizeScore(rawValue, 0, 1),
    wins: player.baseWins,
    draws: player.draws ?? 0,
    gamesPlayed: player.gamesPlayed,
  }
}

/**
 * The pod diff that gives the factor its full score (and its negative none; 0 gives half).
 * Pod diff only adds up, so a long history moves towards either end.
 */
export const POD_DIFF_RANGE = 30

/**
 * Pod diff: a running sum over all of a player's games. It starts at 0 and every game adds
 * the placements finished above the one commander MMR predicted against that pod, or takes
 * those finished below it: expected 1st and finished 4th is −3, expected 4th and finished 1st +3.
 */
export function calculatePodDiff(gameContexts: RatingGameContext[]) {
  let podDiff = 0
  for (const context of gameContexts) podDiff += context.performanceDelta
  const last = gameContexts.at(-1)
  const lastChange = last?.performanceDelta ?? 0
  return {
    podDiff,
    podDiffBefore: podDiff - lastChange,
    lastChange,
    lastExpectedPlacement: last?.expectedPlacement ?? 0,
    lastPlacement: last?.effectivePlacement ?? 0,
  }
}

export function calculateCommanderMMRContextScore(gameContexts: RatingGameContext[]) {
  const { podDiff, podDiffBefore, lastChange, lastExpectedPlacement, lastPlacement } = calculatePodDiff(gameContexts)
  return {
    rawValue: podDiff,
    normalizedScore: normalizeScore(podDiff, -POD_DIFF_RANGE, POD_DIFF_RANGE),
    podDiffBefore: round3(podDiffBefore),
    lastChange: round3(lastChange),
    lastExpectedPlacement,
    lastPlacement,
    averagePerformanceDelta: round3(average(gameContexts.map((context) => context.performanceDelta))),
    averageMmrGap: round3(average(gameContexts.map((context) => context.mmrGap))),
  }
}

export function calculateAverageCommanderMMRScore(
  records: PlayerRatingRecord[],
  topCommanderCount = 3,
  minimumGamesPerCommander = 1,
  missingCommanderMmr = 0,
  usePeakCommanderMmr = false,
  commanderSlotReduction = 0,
  /**
   * The colour rule: how many colours the player misses. As many of the lowest counted
   * commanders contribute 0 (true: one, as before).
   */
  zeroLowestCommanders: number | boolean = 0,
  /** Commanders an admin lets count although they have fewer than the minimum games. */
  exceptedCommanders: readonly string[] = [],
) {
  const commanderStats = new Map<string, { gamesPlayed: number; latestMmr: number; peakMmr: number; excepted: boolean }>()
  const exceptedKeys = exceptedCommanderKeys({ commanders: [...exceptedCommanders] })

  for (const record of records) {
    const current = commanderStats.get(record.commander)
    const mmrValue = record.commanderMMRAfter ?? record.commanderMMRBefore ?? 0
    commanderStats.set(record.commander, {
      gamesPlayed: (current?.gamesPlayed ?? 0) + 1,
      latestMmr: mmrValue,
      peakMmr: Math.max(current?.peakMmr ?? mmrValue, mmrValue),
      excepted: current?.excepted ?? exceptedKeys.has(normalizeDeckIdentityKey(record.commander)),
    })
  }

  const configuredTopCommanderCount = Math.max(1, topCommanderCount)
  const sanitizedSlotReduction = Math.max(0, Math.floor(commanderSlotReduction))
  const sanitizedTopCommanderCount = Math.max(1, configuredTopCommanderCount - sanitizedSlotReduction)
  const sanitizedMinimumGames = Math.max(1, minimumGamesPerCommander)
  const sanitizedMissingCommanderMmr = Number.isFinite(missingCommanderMmr) ? missingCommanderMmr : 0
  const eligibleCommanders = [...commanderStats.values()]
    .filter((commander) => commander.gamesPlayed >= sanitizedMinimumGames || commander.excepted)

  const bestCommanderMmrs = eligibleCommanders
    .map((commander) => usePeakCommanderMmr ? commander.peakMmr : commander.latestMmr)
    .sort((left, right) => right - left)
    .slice(0, sanitizedTopCommanderCount)
  const eligibleCommanderSlots = bestCommanderMmrs.length
  const fallbackSlots = sanitizedTopCommanderCount - eligibleCommanderSlots
  // The list is sorted best first, so the lowest counted commanders are the last ones:
  // one of them counts 0 for every missing colour.
  const missingColors = Math.max(0, Math.floor(Number(zeroLowestCommanders) || 0))
  const colorPenalty = Math.min(missingColors, eligibleCommanderSlots)
  let colorPenaltyMmr = 0
  for (let slot = eligibleCommanderSlots - colorPenalty; slot < eligibleCommanderSlots; slot++) {
    colorPenaltyMmr += bestCommanderMmrs[slot] ?? 0
    bestCommanderMmrs[slot] = 0
  }

  while (bestCommanderMmrs.length < sanitizedTopCommanderCount) {
    bestCommanderMmrs.push(sanitizedMissingCommanderMmr)
  }

  const rawValue = average(bestCommanderMmrs)
  return {
    rawValue,
    // Logistic option kept for easy reactivation:
    // normalizedScore: normalizeLogisticScore(
    //   rawValue,
    //   AVERAGE_COMMANDER_MMR_MIN,
    //   AVERAGE_COMMANDER_MMR_MAX,
    //   AVERAGE_COMMANDER_MMR_LOGISTIC_STEEPNESS,
    // ),
    normalizedScore: normalizeScore(rawValue, AVERAGE_COMMANDER_MMR_MIN, AVERAGE_COMMANDER_MMR_MAX),
    averageCommanderMMR: round3(rawValue),
    countedCommanders: eligibleCommanderSlots,
    fallbackSlots,
    configuredCommanderSlots: configuredTopCommanderCount,
    commanderSlotReduction: configuredTopCommanderCount - sanitizedTopCommanderCount,
    availableCommanders: commanderStats.size,
    eligibleCommanders: eligibleCommanders.length,
    minimumGamesPerCommander: sanitizedMinimumGames,
    missingCommanderMmr: round3(sanitizedMissingCommanderMmr),
    usePeakCommanderMmr: usePeakCommanderMmr ? 1 : 0,
    /** Counted commanders the colour rule set to 0. */
    colorPenalty,
    /** Their MMR together, before it was set to 0. */
    colorPenaltyMmr: round3(colorPenaltyMmr),
    exceptedCommanders: eligibleCommanders.filter((commander) => commander.excepted && commander.gamesPlayed < sanitizedMinimumGames).length,
  }
}

export function calculateCommanderSlotReduction(
  records: PlayerRatingRecord[],
  games: PlayerRatingGame[],
  settings: ReturnType<typeof getResolvedLeagueSettings>,
  cache: Omit<RatingFactorCache, 'now'> = {},
) {
  const seasons = cache.seasons ?? getActiveSeasons(settings)
  if (records.length === 0 || seasons.length === 0) return 0

  const timestamps = (cache.index ?? buildRatingGameIndex(games)).rawTimeById
  const firstGameTimestamp = records.reduce((earliest, record) => {
    const timestamp = timestamps.get(record.gameId)
    return timestamp !== undefined && Number.isFinite(timestamp) ? Math.min(earliest, timestamp) : earliest
  }, Number.POSITIVE_INFINITY)
  if (!Number.isFinite(firstGameTimestamp)) return 0

  return seasons
    .filter((season) => season.endMs < firstGameTimestamp)
    .length
}

export function calculateCommanderDiversityScore(records: PlayerRatingRecord[]) {
  if (records.length === 0) {
    return {
      rawValue: 0,
      normalizedScore: 0,
      uniqueCommanders: 0,
      mainCommanderShare: 0,
      entropyRatio: 0,
    }
  }
  const commanderCounts = new Map<string, number>()
  for (const record of records) {
    commanderCounts.set(record.commander, (commanderCounts.get(record.commander) ?? 0) + 1)
  }
  const uniqueCommanders = commanderCounts.size
  const mainCommanderShare = Math.max(...commanderCounts.values()) / records.length
  const entropy = calculateCommanderEntropy([...commanderCounts.values()], records.length)
  const entropyRatio = uniqueCommanders <= 1 ? 0 : entropy / Math.log2(uniqueCommanders)
  const rawValue = ((1 - mainCommanderShare) * 0.5 + entropyRatio * 0.3 + Math.min(1, uniqueCommanders / 10) * 0.2) * 100
  return {
    rawValue,
    normalizedScore: clamp(rawValue, 0, 100),
    uniqueCommanders,
    mainCommanderShare: round3(mainCommanderShare),
    entropyRatio: round3(entropyRatio),
  }
}

/**
 * Activity: games played against a goal set by the season of the first game alone.
 * The year's goal (activityGamesForMax) shrinks by one season's share for every
 * season that had ended before it: 200, 150 or 100 games for a start in Season 1,
 * 2 or 3 of four. Seasons missed after the start never lower it.
 */
export function calculateActivityPointsScore(
  records: PlayerRatingRecord[],
  games: PlayerRatingGame[],
  settings: ReturnType<typeof getResolvedLeagueSettings>,
  cache: RatingFactorCache = {},
) {
  const seasons = cache.seasons ?? getActiveSeasons(settings)
  const now = cache.now ?? Date.now()
  const yearGoal = settings.playerRating.activityGamesForMax
  // Without a game yet: the goal of someone who starts now.
  const missedSeasons = records.length > 0
    ? calculateCommanderSlotReduction(records, games, settings, { ...cache, seasons })
    : seasons.filter((season) => season.endMs < now).length
  const startingSeason = Math.min(missedSeasons, Math.max(0, seasons.length - 1)) + 1
  const gamesForMax = seasons.length > 0
    ? Math.round(yearGoal * (seasons.length - startingSeason + 1) / seasons.length)
    : yearGoal
  const countingGames = records.length
  return {
    rawValue: countingGames,
    normalizedScore: gamesForMax > 0 ? normalizeScore(countingGames, 0, gamesForMax) : 0,
    countingGames,
    gamesForMax,
    /** 1-based; the season the goal is counted from. */
    startingSeason,
    totalSeasons: seasons.length,
  }
}

export function calculateClutchScore(gameContexts: RatingGameContext[]) {
  const clutchValues = gameContexts.map((context) => {
    const winBonus = context.ownRecord.placement === 1
      ? Math.max(0, context.playerRatingGap / 250) + Math.max(0, context.playerPerformanceDelta * 0.4)
      : 0
    const outperformBonus = Math.max(0, context.playerPerformanceDelta) * (1 + Math.max(0, context.playerRatingGap) / 600)
    return { winBonus, outperformBonus, total: winBonus + outperformBonus }
  })

  const rawValue = average(clutchValues.map((entry) => entry.total))

  return {
    rawValue,
    normalizedScore: normalizeScore(rawValue, 0, CLUTCH_MAX),
    averageWinBonus: round3(average(clutchValues.map((entry) => entry.winBonus))),
    averageOutperformBonus: round3(average(clutchValues.map((entry) => entry.outperformBonus))),
    averagePlayerRatingGap: round3(average(gameContexts.map((context) => context.playerRatingGap))),
    averagePlayerPerformanceDelta: round3(average(gameContexts.map((context) => context.playerPerformanceDelta))),
  }
}

function buildFactorDetails(
  player: PlayerRatingPlayerState,
  breakdown: Record<PlayerRatingBreakdownKey, RatingBreakdownEntry>,
  factors: Record<PlayerRatingBreakdownKey, ScoreResult & Record<string, number>>,
) {
  const details = {
    recentPerformance: buildFactorDetail(
      'recentPerformance',
      breakdown.recentPerformance,
      [
        `last 10 avg: ${formatAveragePoints(factors.recentPerformance.last10Average)}`,
        `last 25 avg: ${formatAveragePoints(factors.recentPerformance.last25Average)}`,
        `current season avg: ${formatAveragePoints(factors.recentPerformance.seasonAverage)}`,
        'raw = last10*0.3 + last25*0.6 + season*0.1',
      ],
    ),
    allTimePerformance: buildFactorDetail(
      'allTimePerformance',
      breakdown.allTimePerformance,
      [
        `adjusted avg points: ${formatAveragePoints(factors.allTimePerformance.adjustedAverage)}`,
        `sample confidence: ${Math.round((factors.allTimePerformance.confidenceMultiplier ?? 0) * 100)}%`,
        'raw = adjusted average * confidence',
      ],
    ),
    seasonPoints: buildFactorDetail(
      'seasonPoints',
      breakdown.seasonPoints,
      [
        `season avg points: ${formatAveragePoints(factors.seasonPoints.seasonAverage)}`,
        `played seasons counted: ${Math.round(factors.seasonPoints.playedSeasons ?? 0)}`,
        (factors.seasonPoints.usesConfiguredSeasons ?? 0) > 0
          ? `configured seasons available: ${Math.round(factors.seasonPoints.configuredSeasons ?? 0)}`
          : 'falling back to the latest calendar-season average',
      ],
    ),
    winRate: buildFactorDetail(
      'winRate',
      breakdown.winRate,
      [
        `wins: ${Math.round(factors.winRate.wins ?? 0)}`,
        `games played: ${Math.round(factors.winRate.gamesPlayed ?? 0)}`,
        ...((factors.winRate.draws ?? 0) > 0 ? [`draws (shared 1st, not counted): ${Math.round(factors.winRate.draws ?? 0)}`] : []),
        `raw win rate: ${Math.round((factors.winRate.rawValue ?? 0) * 100)}%`,
      ],
    ),
    commanderMMRContext: buildFactorDetail(
      'commanderMMRContext',
      breakdown.commanderMMRContext,
      [
        `last game: expected ${round3(factors.commanderMMRContext.lastExpectedPlacement ?? 0)}, finished ${round3(factors.commanderMMRContext.lastPlacement ?? 0)}: ${formatPodDiff(factors.commanderMMRContext.lastChange ?? 0)}`,
        `pod diff: ${formatPodDiff(factors.commanderMMRContext.podDiffBefore ?? 0)} → ${formatPodDiff(factors.commanderMMRContext.rawValue ?? 0)}`,
        `avg placement over/under expectation: ${round3(factors.commanderMMRContext.averagePerformanceDelta ?? 0)}`,
        `avg MMR gap vs pod: ${round3(factors.commanderMMRContext.averageMmrGap ?? 0)}`,
        'starts at 0; positive values mean you beat MMR expectations',
        `expected placement: 1, plus 1 for each commander more than ${COMMANDER_MMR_TIE_RANGE} MMR stronger and 0.5 for each within ${COMMANDER_MMR_TIE_RANGE} MMR either way; tied finishes count as the average of their places`,
      ],
    ),
    averageCommanderMMR: buildFactorDetail(
      'averageCommanderMMR',
      breakdown.averageCommanderMMR,
      [
        `average commander MMR: ${round3(factors.averageCommanderMMR.averageCommanderMMR ?? 0)}`,
        `best commanders counted: ${Math.round(factors.averageCommanderMMR.countedCommanders ?? 0)}`,
        `minimum games per commander: ${Math.round(factors.averageCommanderMMR.minimumGamesPerCommander ?? 0)}`,
        `fallback MMR for missing or lower-rated slots: ${round3(factors.averageCommanderMMR.missingCommanderMmr ?? 0)}`,
        `fallback slots used: ${Math.round(factors.averageCommanderMMR.fallbackSlots ?? 0)}`,
        `MMR source: ${(factors.averageCommanderMMR.usePeakCommanderMmr ?? 0) > 0 ? 'peak ever' : 'current'}`,
        `eligible commanders: ${Math.round(factors.averageCommanderMMR.eligibleCommanders ?? 0)}`,
        ...((factors.averageCommanderMMR.exceptedCommanders ?? 0) > 0
          ? [`commanders an admin lets count with fewer games: ${Math.round(factors.averageCommanderMMR.exceptedCommanders ?? 0)}`]
          : []),
        ...((factors.averageCommanderMMR.colorPenalty ?? 0) > 0
          ? [factors.averageCommanderMMR.colorPenalty === 1
            ? `colour rule: a colour is missing, so the lowest counted commander (${round3(factors.averageCommanderMMR.colorPenaltyMmr ?? 0)} MMR) counts 0`
            : `colour rule: ${factors.averageCommanderMMR.colorPenalty} colours are missing, so the ${factors.averageCommanderMMR.colorPenalty} lowest counted commanders (${round3(factors.averageCommanderMMR.colorPenaltyMmr ?? 0)} MMR together) count 0`]
          : []),
        `commanders available: ${Math.round(factors.averageCommanderMMR.availableCommanders ?? 0)}`,
        'higher values mean your regular commander pool is stronger on average',
      ],
    ),
    activityPoints: buildFactorDetail(
      'activityPoints',
      breakdown.activityPoints,
      [
        `counting games: ${Math.round(factors.activityPoints.countingGames ?? 0)}`,
        `goal from: Season ${Math.round(factors.activityPoints.startingSeason ?? 1)} of ${Math.round(factors.activityPoints.totalSeasons ?? 0)}`,
        `maximum at: ${Math.round(factors.activityPoints.gamesForMax ?? 0)} counting games`,
      ],
    ),
    clutch: buildFactorDetail(
      'clutch',
      breakdown.clutch,
      [
        `avg win bonus: ${round3(factors.clutch.averageWinBonus ?? 0)}`,
        `avg outperform bonus: ${round3(factors.clutch.averageOutperformBonus ?? 0)}`,
        `avg player-rating gap vs pod: ${round3(factors.clutch.averagePlayerRatingGap ?? 0)}`,
        'rewards wins and overperforming against stronger-rated players',
      ],
    ),
    commanderDiversity: buildFactorDetail(
      'commanderDiversity',
      breakdown.commanderDiversity,
      [
        `unique commanders: ${Math.round(factors.commanderDiversity.uniqueCommanders ?? 0)}`,
        `main commander share: ${Math.round((factors.commanderDiversity.mainCommanderShare ?? 0) * 100)}%`,
        `entropy ratio: ${round3(factors.commanderDiversity.entropyRatio ?? 0)}`,
        'mixes spread, entropy, and breadth of commander pool',
      ],
    ),
  } satisfies Record<PlayerRatingBreakdownKey, PlayerRatingFactorDetail>
  for (const key of FACTOR_KEYS) details[key].values = factors[key]
  return details
}

function buildFactorDetail(
  key: PlayerRatingBreakdownKey,
  breakdown: RatingBreakdownEntry,
  detailLines: string[],
): PlayerRatingFactorDetail {
  return {
    key,
    label: FACTOR_META[key].label,
    description: FACTOR_META[key].description,
    formula: FACTOR_META[key].formula,
    rawValue: breakdown.rawValue,
    normalizedScore: breakdown.normalizedScore,
    weight: breakdown.weight,
    weightedContribution: breakdown.weightedContribution,
    detailLines,
    values: {},
  }
}

function buildPartialPlayer(
  player: PlayerRatingPlayerState,
  records: PlayerRatingRecord[],
): PlayerRatingPlayerState {
  const { wins, draws } = countWinsAndDraws(records)
  return {
    ...player,
    gamesPlayed: records.length,
    baseWins: wins,
    draws,
    totalPoints: round3(records.reduce((sum, record) => sum + record.finalPoints, 0)),
  }
}

function buildFallbackSnapshot(computation: RatingComputation) {
  return {
    gameId: '',
    date: 'Now',
    label: 'Now',
    system: computation.result.system,
    commander: '',
    placement: 0,
    rating: computation.result.rating,
    weightedScore: computation.result.weightedScore,
    provisional: computation.result.provisional,
    gamesPlayed: 0,
    breakdown: computation.result.breakdown,
    factors: computation.factors,
  } satisfies PlayerRatingSnapshot
}


function createZeroBreakdown(): Record<PlayerRatingBreakdownKey, RatingBreakdownEntry> {
  return Object.fromEntries(
    FACTOR_KEYS.map((key) => [key, buildBreakdownEntry(0, 0, 0)]),
  ) as Record<PlayerRatingBreakdownKey, RatingBreakdownEntry>
}

function createZeroFactorDetails(): Record<PlayerRatingBreakdownKey, PlayerRatingFactorDetail> {
  const breakdown = createZeroBreakdown()
  return Object.fromEntries(
    FACTOR_KEYS.map((key) => [key, buildFactorDetail(key, breakdown[key], [])]),
  ) as Record<PlayerRatingBreakdownKey, PlayerRatingFactorDetail>
}

// `toLocaleDateString` builds a new formatter on every call; reuse one instead.
let snapshotDateFormatter: Intl.DateTimeFormat | null = null
const snapshotDateLabels = new Map<number, string>()

function formatSnapshotDate(value: string | Date | undefined) {
  if (!value) return 'Unknown'
  const timestamp = new Date(value).getTime()
  if (Number.isNaN(timestamp)) return 'Unknown'
  let label = snapshotDateLabels.get(timestamp)
  if (label === undefined) {
    snapshotDateFormatter ??= new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
    label = snapshotDateFormatter.format(timestamp)
    snapshotDateLabels.set(timestamp, label)
  }
  return label
}

const FACTOR_KEYS: PlayerRatingBreakdownKey[] = [
  'recentPerformance',
  'allTimePerformance',
  'seasonPoints',
  'winRate',
  'commanderMMRContext',
  'averageCommanderMMR',
  'activityPoints',
  'clutch',
  'commanderDiversity',
]

const FACTOR_META: Record<PlayerRatingBreakdownKey, { label: string, description: string, formula: string }> = {
  recentPerformance: {
    label: 'Recent Form',
    description: 'Recent games matter most, with current-season form still contributing.',
    formula: 'Normalize(last10*0.3 + last25*0.6 + season*0.1) × weight',
  },
  allTimePerformance: {
    label: 'All-Time Performance',
    description: 'Long-term adjusted point average, scaled up as your sample becomes trustworthy.',
    formula: 'Normalize(adjusted average * sample confidence) × weight',
  },
  seasonPoints: {
    label: 'Season Points',
    description: 'Rewards stronger average points across the configured league seasons.',
    formula: 'Normalize(average of started season point averages) x weight',
  },
  winRate: {
    label: 'Win Rate',
    description: 'How often you actually convert games into wins. A draw (shared 1st place) counts as neither a win nor a loss.',
    formula: 'Normalize(wins / (games played - draws)) × weight',
  },
  commanderMMRContext: {
    label: 'Pod Diff',
    description: 'Starts at 0. Every game adds the placements you finished above the one your commander MMR predicted against the pod, or takes those you finished below it.',
    formula: 'Normalize(sum of (expected placement - actual placement)) × weight',
  },
  averageCommanderMMR: {
    label: 'Average Commander MMR',
    description: 'Rewards maintaining a stronger commander pool using linear normalization across the configured MMR range.',
    formula: 'Normalize(avg commander MMR) × weight',
  },
  activityPoints: {
    label: 'Activity',
    description: 'Rewards games played regardless of performance. Every game counts toward the configured maximum.',
    formula: 'Normalize(counting games / games for maximum) × weight',
  },
  clutch: {
    label: 'Finishes Against Stronger Players',
    description: 'Rewards wins and better-than-expected finishes against players with a higher pre-game rating.',
    formula: 'Normalize(avg(player win bonus + player outperform bonus)) × weight',
  },
  commanderDiversity: {
    label: 'Commander Diversity',
    description: 'Rewards breadth of commander choices instead of overfocusing on one deck.',
    formula: 'Normalize(diversity blend of spread, entropy, and breadth) × weight',
  },
}

/** A factor's part of the weighted score, unrounded (the breakdown shows it rounded). */
function exactContribution(factor: ScoreResult, weight: number) {
  return Number.isFinite(factor.normalizedScore) ? factor.normalizedScore * weight : 0
}

function buildBreakdownEntry(rawValue: number, normalizedScore: number, weight: number): RatingBreakdownEntry {
  return {
    rawValue: round3(rawValue),
    normalizedScore: round3(normalizedScore),
    weight,
    weightedContribution: round3(normalizedScore * weight),
  }
}

function buildGameContexts(
  playerName: string,
  gameRecords: Record<string, Record<string, PlayerRatingRecord>>,
  games: PlayerRatingGame[],
  config: PlayerRatingConfig,
  index: RatingGameIndex = buildRatingGameIndex(games),
  orderedRecords?: PlayerRatingRecord[],
) {
  const contextKey = `${playerName}|${config.commanderMMRPointModifier.enabled}|${config.commanderMMRPointModifier.maxModifierPercent}`

  return (orderedRecords ?? getOrderedPlayerRecords(playerName, gameRecords, games, index.orderById))
    .map((record) => {
      const game = index.firstGameById.get(record.gameId)
      if (!game) return null

      const podRecords = game.players
        .map((player) => gameRecords[player.name]?.[game.gameId])
        .filter((entry): entry is PlayerRatingRecord => Boolean(entry))

      const cached = gameContextCache.get(record)
      if (
        cached
        && cached.game === game
        && cached.key === contextKey
        && cached.podRecords.length === podRecords.length
        && cached.podRecords.every((entry, podIndex) => entry === podRecords[podIndex])
      ) {
        return cached.context
      }

      const opponents = podRecords.filter((entry) => entry.playerName !== playerName)
      const averageOpponentCommanderMMR = average(opponents.map((entry) => entry.commanderMMRBefore))
      const mmrGap = averageOpponentCommanderMMR - record.commanderMMRBefore
      const modifierCap = config.commanderMMRPointModifier.maxModifierPercent
      const modifierPercent = config.commanderMMRPointModifier.enabled
        ? clamp((mmrGap / 600) * modifierCap, -modifierCap, modifierCap)
        : 0
      const adjustedBaselinePoints = round3(record.basePoints * (1 + modifierPercent / 100))
      const expectedPlacement = getExpectedPlacementFromCommanderMMR(record, podRecords)
      const effectivePlacement = getSharedPlacementAverage(record, podRecords)
      const performanceDelta = expectedPlacement - effectivePlacement
      const averageOpponentPlayerRating = average(opponents.map((entry) => entry.ratingBefore ?? 0))
      const ownPlayerRating = record.ratingBefore ?? 0
      const playerRatingGap = averageOpponentPlayerRating - ownPlayerRating
      const expectedPlayerPlacement = getExpectedPlacementFromPlayerRating(record, podRecords)
      const playerPerformanceDelta = expectedPlayerPlacement - record.placement

      const context = {
        ownRecord: record,
        opponents,
        adjustedBaselinePoints,
        expectedPlacement,
        effectivePlacement,
        performanceDelta,
        mmrGap,
        averageOpponentCommanderMMR,
        expectedPlayerPlacement,
        playerPerformanceDelta,
        playerRatingGap,
        averageOpponentPlayerRating,
      } satisfies RatingGameContext
      gameContextCache.set(record, { game, key: contextKey, podRecords, context })
      return context
    })
    .filter((entry): entry is RatingGameContext => entry !== null)
}

// A game context only depends on the record, its game's pod records and the modifier
// config. Those record fields never change once a game is processed, so the replay,
// standings and history snapshots reuse contexts while the pod records are the same objects.
const gameContextCache = new WeakMap<PlayerRatingRecord, {
  game: PlayerRatingGame
  key: string
  podRecords: PlayerRatingRecord[]
  context: RatingGameContext
}>()

function getOrderedPlayerRecords(
  playerName: string,
  gameRecords: Record<string, Record<string, PlayerRatingRecord>>,
  games: PlayerRatingGame[],
  order: Map<string, number> = new Map(games.map((game, index) => [game.gameId, index])),
) {
  return Object.values(gameRecords[playerName] ?? {})
    .sort((a, b) => (order.get(a.gameId) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.gameId) ?? Number.MAX_SAFE_INTEGER))
}

/**
 * Commanders whose MMR is this close (or closer) count as equally strong when
 * pod diff predicts placements (rules 11.4).
 */
export const COMMANDER_MMR_TIE_RANGE = 50

/**
 * The placement commander MMR predicts for each commander of a pod (same order), as
 * rules 11.4 has it. Start at 1 and compare with every other commander one by one:
 *
 * - more than COMMANDER_MMR_TIE_RANGE stronger: +1
 * - within COMMANDER_MMR_TIE_RANGE either way: +0.5
 * - more than COMMANDER_MMR_TIE_RANGE weaker: +0
 *
 * Every pair adds 1 between them, so a pod's expected placements add up to its real
 * ones and pod diff sums to 0 in every game: four commanders at 1500 all expect 2.5;
 * 1600 / 1560 / 1540 / 1500 expect 1.5, 2, 3, 3.5.
 */
export function expectedPlacementsFromCommanderMmr(mmrs: number[], tieRange = COMMANDER_MMR_TIE_RANGE) {
  return mmrs.map((own, index) => {
    let expected = 1
    mmrs.forEach((other, otherIndex) => {
      if (otherIndex === index) return
      if (other - own > tieRange) expected += 1
      else if (Math.abs(other - own) <= tieRange) expected += 0.5
    })
    return expected
  })
}

function getExpectedPlacementFromCommanderMMR(
  ownRecord: PlayerRatingRecord,
  podRecords: PlayerRatingRecord[],
) {
  const pod = podRecords.includes(ownRecord) ? podRecords : [...podRecords, ownRecord]
  const mmrs = pod.map((record) => record.commanderMMRBefore)
  return expectedPlacementsFromCommanderMmr(mmrs)[pod.indexOf(ownRecord)] ?? 1
}

/**
 * Tied finishers share the places their tie covers, so pod diff counts the
 * average of those places: two players dying first in a pod of four both
 * finish 3.5, not 3rd.
 */
function getSharedPlacementAverage(record: PlayerRatingRecord, podRecords: PlayerRatingRecord[]) {
  const share = podRecords.length > 0
    ? podRecords.filter((entry) => entry.placement === record.placement).length
    : (record.placementShare ?? 1)
  return record.placement + (Math.max(1, share) - 1) / 2
}

function getExpectedPlacementFromPlayerRating(
  ownRecord: PlayerRatingRecord,
  podRecords: PlayerRatingRecord[],
) {
  const ownRating = ownRecord.ratingBefore ?? 0
  const higher = podRecords.filter((record) => (record.ratingBefore ?? 0) > ownRating).length
  const tied = podRecords.filter((record) => (record.ratingBefore ?? 0) === ownRating).length
  return 1 + higher + Math.max(0, tied - 1) / 2
}

function calculateCommanderEntropy(counts: number[], total: number) {
  if (total <= 0) return 0
  return counts.reduce((sum, count) => {
    const probability = count / total
    return probability <= 0 ? sum : sum - probability * Math.log2(probability)
  }, 0)
}

function getCurrentSeasonYear(gamesById: Map<string, PlayerRatingGame>) {
  const latest = [...gamesById.values()].at(-1)
  if (!latest) return null
  const date = new Date(latest.date)
  return Number.isNaN(date.getTime()) ? null : leagueYearForDate(date)
}

function getCurrentSeasonRange(
  settings: ReturnType<typeof getResolvedLeagueSettings>,
  now = Date.now(),
  activeSeasons?: LeagueSeasonRange[],
) {
  const seasons = activeSeasons ?? getActiveSeasons(settings)
  if (seasons.length === 0) return null
  return seasons.find((season) => now >= season.startMs && now <= season.endMs)
    ?? seasons.filter((season) => season.startMs <= now).at(-1)
    ?? null
}

/**
 * A pod diff as shown to players, with a sign: "+12", "−3", "+1.5". Placements are whole,
 * but tied commanders share their expected places, so halves occur.
 */
export function formatPodDiff(value: number) {
  const rounded = Math.round(value * 10) / 10
  const text = Math.abs(rounded).toLocaleString('en-US', { maximumFractionDigits: 1 })
  if (rounded > 0) return `+${text}`
  if (rounded < 0) return `−${text}`
  return '0'
}

function average(values: number[]) {
  const finite = values.filter((value) => Number.isFinite(value))
  if (finite.length === 0) return 0
  return finite.reduce((sum, value) => sum + value, 0) / finite.length
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function round3(value: number) {
  return Math.round(value * 1000) / 1000
}
