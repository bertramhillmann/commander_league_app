import {
  DEFAULT_BASE_RATINGS,
  type PlacementRating,
} from '~/utils/scoringDefaults'
import { normalizeLeagueEvents, type LeagueEvents } from '~/utils/leagueEvents'
import { normalizeStarterSets, type StarterSet } from '~/utils/starterSets'
import { leagueDayEnd, leagueDayStart, leagueYearOf } from '~/utils/timeZone'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

export const DEFAULT_LOOSTER_COST = 2.4
export const DEFAULT_COMMANDER_SLOT_2_COST = 5
export const DEFAULT_COMMANDER_SLOT_3_COST = 10
/** Percent of the euro price of a bought Looster that the buyer owes the prize pool. */
export const DEFAULT_LOOSTER_PRIZE_POOL_SHARE = 50

/** When a shop item goes on sale: at the start of a season, or on a date (YYYY-MM-DD) when one is set. */
export interface ShopRelease {
  season: number
  date: string
}

export const DEFAULT_COMMANDER_SLOT_2_RELEASE: ShopRelease = { season: 3, date: '' }
export const DEFAULT_COMMANDER_SLOT_3_RELEASE: ShopRelease = { season: 4, date: '' }
export const DEFAULT_PLAYER_RATING_MIN = 0
export const DEFAULT_PLAYER_RATING_MAX = 4000
export const DEFAULT_PLAYER_RATING_PROVISIONAL_GAMES = 10
export const DEFAULT_PLAYER_RATING_ACTIVITY_GAMES_FOR_MAX = 200
export const DEFAULT_PLAYER_RATING_MMR_POINT_MODIFIER_MAX = 50
export const DEFAULT_PLAYER_RATING_LPOINT_MMR_MODIFIER_ENABLED = false
export const DEFAULT_PLAYER_RATING_TOP_COMMANDERS_FOR_AVERAGE_MMR = 3
export const DEFAULT_PLAYER_RATING_MIN_GAMES_FOR_AVERAGE_COMMANDER_MMR = 10
export const DEFAULT_PLAYER_RATING_MISSING_COMMANDER_MMR = 0
export const DEFAULT_STANDINGS_SEASON_COUNT = 4
/**
 * Last day (German time) on which a player new to the league can play their first counting game.
 * After it, no game with a player who has none by then can be entered. Admins change it under
 * Settings → Joining the League; an empty date there means no deadline.
 */
export const DEFAULT_FIRST_GAME_UNTIL = '2027-08-02'
/** Games a player needs in a season; a finished season with fewer scores 0 for them. */
export const SEASON_MINIMUM_GAMES = 10

/**
 * What an admin lets count for one player although the rules would not (admin page "Players",
 * "Set exceptions"):
 * - seasons: season numbers (1 = Season 1) that count with the player's average although they
 *   played fewer than SEASON_MINIMUM_GAMES games in them (no games: the season is left out);
 * - commanders: commanders that count as tributes (and for the colours) although they have
 *   fewer games than the minimum games per commander;
 * - colors: colours (W, U, B, R, G) the colour rule treats as covered.
 */
export interface PlayerRatingExceptions {
  seasons: number[]
  commanders: string[]
  colors: string[]
}

export const MAX_EXCEPTION_COMMANDERS = 50
const EXCEPTION_COLORS = ['W', 'U', 'B', 'R', 'G']
const NO_RATING_EXCEPTIONS: PlayerRatingExceptions = Object.freeze({ seasons: [], commanders: [], colors: [] }) as PlayerRatingExceptions

/** Exceptions as stored: unknown values dropped, every list sorted and without doubles. */
export function normalizeRatingExceptions(raw: unknown): PlayerRatingExceptions {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const list = (value: unknown) => (Array.isArray(value) ? value : [])
  const seasons = [...new Set(list(source.seasons).map(Number).filter((value) => Number.isInteger(value) && value >= 1 && value <= 52))]
    .sort((left, right) => left - right)
  const commanderByKey = new Map<string, string>()
  for (const value of list(source.commanders)) {
    const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
    if (name && !commanderByKey.has(normalizeDeckIdentityKey(name))) commanderByKey.set(normalizeDeckIdentityKey(name), name)
  }
  const given = list(source.colors).map((color) => String(color).trim().toUpperCase())
  const colors = EXCEPTION_COLORS.filter((color) => given.includes(color))
  return {
    seasons,
    commanders: [...commanderByKey.values()].slice(0, MAX_EXCEPTION_COMMANDERS).sort((left, right) => left.localeCompare(right)),
    colors,
  }
}

export function hasRatingExceptions(exceptions: PlayerRatingExceptions) {
  return exceptions.seasons.length > 0 || exceptions.commanders.length > 0 || exceptions.colors.length > 0
}

/** Every player's exceptions, by player name key; players without any are left out. */
export function normalizeRatingExceptionsMap(raw: unknown): Record<string, PlayerRatingExceptions> {
  if (!raw || typeof raw !== 'object') return {}
  return Object.fromEntries(Object.entries(raw as Record<string, unknown>).flatMap(([key, value]) => {
    const normalizedKey = normalizeDeckIdentityKey(key)
    const exceptions = normalizeRatingExceptions(value)
    return normalizedKey && hasRatingExceptions(exceptions) ? [[normalizedKey, exceptions]] : []
  }))
}

/** One player's exceptions, from raw or resolved settings (none when the player has none). */
export function ratingExceptionsFor(
  settings: { ratingExceptions?: Record<string, Partial<PlayerRatingExceptions>> } | null | undefined,
  playerName: string,
): PlayerRatingExceptions {
  const stored = settings?.ratingExceptions?.[normalizeDeckIdentityKey(playerName)]
  return stored ? normalizeRatingExceptions(stored) : NO_RATING_EXCEPTIONS
}

/** Commanders (by deck identity key) an admin lets count as tributes. */
export function exceptedCommanderKeys(exceptions: Pick<PlayerRatingExceptions, 'commanders'>) {
  return new Set(exceptions.commanders.map((name) => normalizeDeckIdentityKey(name)))
}

export interface SeasonConfig {
  enabled: boolean
  leagueStartDate: string
  leagueEndDate: string
  seasonCount: number
  /** Optional manually selected starts, indexed from Season 1. Empty entries use generated dates. */
  seasonStartDates: string[]
}

export interface LeagueSeasonRange {
  index: number
  label: string
  startDate: string
  endDate: string
  startMs: number
  endMs: number
}

export interface PlayerRatingWeights {
  recentPerformance: number
  allTimePerformance: number
  seasonPoints: number
  winRate: number
  commanderMMRContext: number
  averageCommanderMMR: number
  commanderPoints: number
  clutch: number
  commanderDiversity: number
}

export const PLAYER_RATING_WEIGHT_KEYS: (keyof PlayerRatingWeights)[] = [
  'recentPerformance',
  'allTimePerformance',
  'seasonPoints',
  'winRate',
  'commanderMMRContext',
  'averageCommanderMMR',
  'commanderPoints',
  'clutch',
  'commanderDiversity',
]

export interface PlayerRatingConfig {
  minRating: number
  maxRating: number
  provisionalGames: number
  activityGamesForMax: number
  topCommandersForAverageMmr: number
  minimumGamesForAverageCommanderMmr: number
  missingCommanderMmr: number
  usePeakCommanderMmrForAverage: boolean
  lPointMmrModifier: {
    enabled: boolean
  }
  commanderMMRPointModifier: {
    enabled: boolean
    maxModifierPercent: number
  }
  weights: PlayerRatingWeights
}

export const DEFAULT_PLAYER_RATING_WEIGHTS: PlayerRatingWeights = {
  recentPerformance: 0.32,
  allTimePerformance: 0.21,
  seasonPoints: 0,
  winRate: 0.12,
  commanderMMRContext: 0.10,
  averageCommanderMMR: 0.08,
  commanderPoints: 0.05,
  clutch: 0.07,
  commanderDiversity: 0.05,
}

export interface LeagueSettingsDocument {
  points?: Partial<Record<number, PlacementRating[]>>
  playerRating?: {
    minRating?: number
    maxRating?: number
    provisionalGames?: number
    activityGamesForMax?: number
    topCommandersForAverageMmr?: number
    minimumGamesForAverageCommanderMmr?: number
    missingCommanderMmr?: number
    usePeakCommanderMmrForAverage?: boolean
    lPointMmrModifier?: {
      enabled?: boolean
    }
    commanderMMRPointModifier?: {
      enabled?: boolean
      maxModifierPercent?: number
    }
    weights?: Partial<PlayerRatingWeights>
  }
  /** Stored under `standings` for compatibility with existing league documents. */
  standings?: {
    seasonalRanking?: {
      enabled?: boolean
      leagueStartDate?: string
      leagueEndDate?: string
      seasonCount?: number
      seasonStartDates?: string[]
    }
  }
  shop?: {
    loosterCost?: number
    /** Set `loosterCost` from the number of players (utils/loosterPoints: calcAutoLoosterCost). */
    autoLoosterCost?: boolean
    /** Percent (0–100) of a Looster's euro price that goes to the prize pool. */
    loosterPrizePoolShare?: number
    commanderSlot2Cost?: number
    commanderSlot3Cost?: number
    commanderSlot2Release?: Partial<ShopRelease>
    commanderSlot3Release?: Partial<ShopRelease>
    /** Loosters, drafts and starting sets only from sets that were once Standard legal (utils/standardSets). */
    standardSetsOnly?: boolean
  }
  /** Starting booster displays (utils/starterSets). */
  starter?: {
    /** "Allowed Starter Sets": the displays players choose from. */
    sets?: StarterSet[]
    /** "Start the league": players see only their starting display until it is complete. */
    leagueStart?: boolean
  }
  /** Draft / sealed events and free dates (utils/leagueEvents). */
  dates?: Partial<LeagueEvents>
  /** Show the games of a past league instead of the games in the league window. */
  demo?: {
    enabled?: boolean
    year?: number | null
  }
  /** Rating exceptions per player, by player name key (see PlayerRatingExceptions). */
  ratingExceptions?: Record<string, Partial<PlayerRatingExceptions>>
  /** Set codes (lower case) whose cards are illegal: never added to a cardpool. */
  bannedSets?: string[]
  /** Joining the league: `firstGameUntil` (YYYY-MM-DD, '' for none), see DEFAULT_FIRST_GAME_UNTIL. */
  joining?: {
    firstGameUntil?: string
  }
}

export interface DemoConfig {
  enabled: boolean
  /** League year (the `league` field of games) shown while demo mode is on. */
  year: number | null
}

export interface ResolvedLeagueSettings {
  points: Record<number, PlacementRating[]>
  playerRating: PlayerRatingConfig
  seasons: SeasonConfig
  shop: {
    loosterCost: number
    autoLoosterCost: boolean
    loosterPrizePoolShare: number
    commanderSlot2Cost: number
    commanderSlot3Cost: number
    commanderSlot2Release: ShopRelease
    commanderSlot3Release: ShopRelease
    standardSetsOnly: boolean
  }
  starter: {
    sets: StarterSet[]
    leagueStart: boolean
  }
  dates: LeagueEvents
  demo: DemoConfig
  ratingExceptions: Record<string, PlayerRatingExceptions>
  bannedSets: string[]
  joining: {
    /** YYYY-MM-DD, or '' when new players may join at any time. */
    firstGameUntil: string
  }
}

let runtimeLeagueSettings: LeagueSettingsDocument | null = null

export function setRuntimeLeagueSettings(settings: LeagueSettingsDocument | null | undefined) {
  runtimeLeagueSettings = settings ? clone(settings) : null
}

export function getRuntimeLeagueSettings() {
  return runtimeLeagueSettings
}

let cachedRuntimeResolution: { source: LeagueSettingsDocument | null; resolved: ResolvedLeagueSettings } | null = null

/**
 * Resolved runtime settings, shared between calls until the runtime settings change.
 * Hot read-only paths (point tables) call this thousands of times per league
 * computation. The result must be treated as read-only; use
 * `getResolvedLeagueSettings()` to get a fresh object you may mutate.
 */
export function getCachedResolvedLeagueSettings(): ResolvedLeagueSettings {
  if (!cachedRuntimeResolution || cachedRuntimeResolution.source !== runtimeLeagueSettings) {
    cachedRuntimeResolution = {
      source: runtimeLeagueSettings,
      resolved: getResolvedLeagueSettings(runtimeLeagueSettings),
    }
  }
  return cachedRuntimeResolution.resolved
}

export function getResolvedLeagueSettings(settings?: LeagueSettingsDocument | null): ResolvedLeagueSettings {
  const source = settings ?? runtimeLeagueSettings ?? null
  const rating = source?.playerRating
  // Components sometimes pass already-resolved settings back in; those carry `seasons`.
  const seasonal = source?.standings?.seasonalRanking ?? (source as Partial<ResolvedLeagueSettings> | null)?.seasons

  return {
    points: resolvePoints(source?.points),
    playerRating: {
      minRating: toNumberOr(rating?.minRating, DEFAULT_PLAYER_RATING_MIN),
      maxRating: toNumberOr(rating?.maxRating, DEFAULT_PLAYER_RATING_MAX),
      provisionalGames: Math.max(1, Math.round(toNumberOr(
        rating?.provisionalGames,
        DEFAULT_PLAYER_RATING_PROVISIONAL_GAMES,
      ))),
      activityGamesForMax: Math.max(1, Math.round(toNumberOr(
        rating?.activityGamesForMax,
        DEFAULT_PLAYER_RATING_ACTIVITY_GAMES_FOR_MAX,
      ))),
      topCommandersForAverageMmr: Math.max(1, Math.round(toNumberOr(
        rating?.topCommandersForAverageMmr,
        DEFAULT_PLAYER_RATING_TOP_COMMANDERS_FOR_AVERAGE_MMR,
      ))),
      minimumGamesForAverageCommanderMmr: Math.max(1, Math.round(toNumberOr(
        rating?.minimumGamesForAverageCommanderMmr,
        DEFAULT_PLAYER_RATING_MIN_GAMES_FOR_AVERAGE_COMMANDER_MMR,
      ))),
      missingCommanderMmr: toNumberOr(rating?.missingCommanderMmr, DEFAULT_PLAYER_RATING_MISSING_COMMANDER_MMR),
      usePeakCommanderMmrForAverage: rating?.usePeakCommanderMmrForAverage ?? false,
      lPointMmrModifier: {
        enabled: rating?.lPointMmrModifier?.enabled ?? DEFAULT_PLAYER_RATING_LPOINT_MMR_MODIFIER_ENABLED,
      },
      commanderMMRPointModifier: {
        enabled: rating?.commanderMMRPointModifier?.enabled ?? true,
        maxModifierPercent: Math.max(0, toNumberOr(
          rating?.commanderMMRPointModifier?.maxModifierPercent,
          DEFAULT_PLAYER_RATING_MMR_POINT_MODIFIER_MAX,
        )),
      },
      weights: Object.fromEntries(
        PLAYER_RATING_WEIGHT_KEYS.map((key) => [
          key,
          toNumberOr(rating?.weights?.[key], DEFAULT_PLAYER_RATING_WEIGHTS[key]),
        ]),
      ) as unknown as PlayerRatingWeights,
    },
    seasons: {
      enabled: seasonal?.enabled ?? false,
      leagueStartDate: normalizeDateInput(seasonal?.leagueStartDate),
      leagueEndDate: normalizeDateInput(seasonal?.leagueEndDate),
      seasonCount: Math.max(1, Math.round(toNumberOr(seasonal?.seasonCount, DEFAULT_STANDINGS_SEASON_COUNT))),
      seasonStartDates: (seasonal?.seasonStartDates ?? []).map((date) => normalizeDateInput(date)),
    },
    shop: {
      loosterCost: toNumberOr(source?.shop?.loosterCost, DEFAULT_LOOSTER_COST),
      autoLoosterCost: source?.shop?.autoLoosterCost === true,
      loosterPrizePoolShare: Math.min(100, Math.max(0, toNumberOr(source?.shop?.loosterPrizePoolShare, DEFAULT_LOOSTER_PRIZE_POOL_SHARE))),
      commanderSlot2Cost: toNumberOr(source?.shop?.commanderSlot2Cost, DEFAULT_COMMANDER_SLOT_2_COST),
      commanderSlot3Cost: toNumberOr(source?.shop?.commanderSlot3Cost, DEFAULT_COMMANDER_SLOT_3_COST),
      commanderSlot2Release: normalizeShopRelease(source?.shop?.commanderSlot2Release, DEFAULT_COMMANDER_SLOT_2_RELEASE),
      commanderSlot3Release: normalizeShopRelease(source?.shop?.commanderSlot3Release, DEFAULT_COMMANDER_SLOT_3_RELEASE),
      standardSetsOnly: source?.shop?.standardSetsOnly === true,
    },
    starter: {
      sets: normalizeStarterSets(source?.starter?.sets),
      leagueStart: source?.starter?.leagueStart === true,
    },
    dates: normalizeLeagueEvents(source?.dates),
    demo: {
      enabled: source?.demo?.enabled === true,
      year: normalizeLeagueYear(source?.demo?.year),
    },
    ratingExceptions: normalizeRatingExceptionsMap(source?.ratingExceptions),
    bannedSets: normalizeBannedSets(source?.bannedSets),
    joining: {
      // Saved as '' when an admin removed the deadline: only a missing value means the default.
      firstGameUntil: typeof source?.joining?.firstGameUntil === 'string'
        ? normalizeDateInput(source.joining.firstGameUntil)
        : DEFAULT_FIRST_GAME_UNTIL,
    },
  }
}

/** Set codes as admins type them ("MUL, fca"): lower case, without doubles, in the order given. */
export function normalizeBannedSets(raw: unknown): string[] {
  const values = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[\s,;]+/) : []
  return [...new Set(values
    .map((value) => (typeof value === 'string' ? value.trim().toLowerCase() : ''))
    .filter((code) => /^[a-z0-9]{2,6}$/.test(code)))].slice(0, 100)
}

/** A banned set with the sets it belongs to on Scryfall (GET /api/banned-sets). */
export interface BannedSetLineage {
  /** The banned set's code, lower case, as the admins typed it. */
  code: string
  /** Its name on Scryfall ('' when Scryfall does not know the code). */
  name: string
  /** The sets it belongs to, nearest first: Multiverse Legends (mul) → ['mom']. */
  parents: string[]
}

/** Whether a printing's set is one of the banned sets. */
export function isBannedSet(set: string | null | undefined, bannedSets: readonly string[]) {
  const code = (set ?? '').trim().toLowerCase()
  return Boolean(code) && bannedSets.includes(code)
}

export function normalizeShopRelease(value: Partial<ShopRelease> | null | undefined, fallback: ShopRelease): ShopRelease {
  return {
    season: Math.max(1, Math.round(toNumberOr(value?.season, fallback.season))),
    date: value ? normalizeDateInput(value.date) : fallback.date,
  }
}

/** The league a game belongs to: the year (German time) in which it started. */
export function leagueYearForDate(value: Date | string | number) {
  return leagueYearOf(value)
}

export function normalizeLeagueYear(value: unknown) {
  const year = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof year === 'number' && Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null
}

/**
 * The league window as timestamps: games outside it are not counted or shown. It runs from
 * midnight German time on the first day to midnight after the last one (utils/timeZone).
 * A missing start or end date leaves that side open.
 */
export function getLeagueWindow(config?: Partial<SeasonConfig> | null) {
  const start = parseDateInput(config?.leagueStartDate)
  const end = parseDateInput(config?.leagueEndDate)
  return {
    startMs: start ? leagueDayStart(formatDateInput(start)) : null,
    endMs: end ? leagueDayEnd(formatDateInput(end)) : null,
  }
}

export function buildLeagueSeasonRanges(config?: Partial<SeasonConfig> | null): LeagueSeasonRange[] {
  const seasonCount = Math.max(1, Math.round(toNumberOr(config?.seasonCount, DEFAULT_STANDINGS_SEASON_COUNT)))
  const start = parseDateInput(config?.leagueStartDate)
  const end = parseDateInput(config?.leagueEndDate)
  if (!start || !end || end.getTime() < start.getTime()) return []

  const dayMs = 86_400_000
  const totalDays = Math.floor((end.getTime() - start.getTime()) / dayMs) + 1
  if (totalDays <= 0) return []

  const generatedStarts = Array.from({ length: seasonCount }, (_unused, index) => {
    const startOffset = Math.floor((index * totalDays) / seasonCount)
    return new Date(start.getTime() + startOffset * dayMs)
  })
  const seasonStarts = generatedStarts.map((generatedStart, index) => {
    const manualStart = parseDateInput(config?.seasonStartDates?.[index])
    return manualStart && manualStart >= start && manualStart <= end ? manualStart : generatedStart
  })

  return seasonStarts.map((seasonStart, index) => {
    const nextSeasonStart = seasonStarts[index + 1]
    const seasonEnd = nextSeasonStart
      ? new Date(Math.max(seasonStart.getTime(), nextSeasonStart.getTime() - dayMs))
      : end
    const startDate = formatDateInput(seasonStart)
    const endDate = formatDateInput(seasonEnd)
    // A season's days run midnight to midnight German time: a game started before
    // midnight counts for the day (and season) it started on.
    return {
      index,
      label: `Season ${index + 1}`,
      startDate,
      endDate,
      startMs: leagueDayStart(startDate),
      endMs: leagueDayEnd(endDate),
    }
  })
}

/**
 * A player's score for one season: their average points per game in it. A season that is over
 * with fewer than SEASON_MINIMUM_GAMES games scores 0: it still counts, the player is not
 * disqualified. Null when the season has not started, ended before the player's first game,
 * or is still running and has no game of theirs yet.
 * endsNow: the running season counts as over already (the "At League's End" view).
 * excepted: an admin lets the season count with the player's average whatever the number of
 * games (PlayerRatingExceptions); without any game it is left out.
 */
export function playerSeasonScore(
  points: number[],
  season: Pick<LeagueSeasonRange, 'startMs' | 'endMs'>,
  now: number,
  firstGameMs: number | null | undefined,
  endsNow = false,
  excepted = false,
): number | null {
  if (season.startMs > now) return null
  if (typeof firstGameMs !== 'number' || !Number.isFinite(firstGameMs) || season.endMs < firstGameMs) return null
  if (!excepted && (endsNow || season.endMs < now) && points.length < SEASON_MINIMUM_GAMES) return 0
  return points.length > 0 ? points.reduce((sum, value) => sum + value, 0) / points.length : null
}

/** Average of a player's season scores, over the started seasons that have a score. */
export function averageSeasonScore(
  seasonScores: Array<number | null> | undefined,
  seasons: LeagueSeasonRange[],
  now = Date.now(),
): number | null {
  const scores = seasons
    .filter((season) => season.startMs <= now)
    .map((season) => seasonScores?.[season.index] ?? null)
    .filter((score): score is number => score !== null && Number.isFinite(score))
  return scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null
}

export function hasActiveSeasons(config?: Partial<SeasonConfig> | null) {
  return Boolean(config?.enabled) && buildLeagueSeasonRanges(config).length > 0
}

function resolvePoints(raw?: Partial<Record<number, PlacementRating[]>>) {
  const resolved: Record<number, PlacementRating[]> = {}

  for (const playerCount of [3, 4, 5]) {
    const defaults = DEFAULT_BASE_RATINGS[playerCount] ?? []
    const rawRatings = raw?.[playerCount] ?? []

    resolved[playerCount] = defaults.map((rating, index) => {
      const configuredLPoints = toNumberOr(rawRatings[index]?.lPoints, rating.lPoints)
      return {
        points: toNumberOr(rawRatings[index]?.points, rating.points),
        // Existing leagues stored L-Points on the old 0–1.2 scale.
        lPoints: configuredLPoints !== 0 && Math.abs(configuredLPoints) <= 2
          ? configuredLPoints * 100
          : configuredLPoints,
      }
    })
  }

  return resolved
}

function parseDateInput(value?: string | null) {
  if (typeof value !== 'string' || !value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    Number.isNaN(date.getTime())
    || date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    return null
  }
  return date
}

function formatDateInput(date: Date) {
  const year = date.getUTCFullYear()
  const month = `${date.getUTCMonth() + 1}`.padStart(2, '0')
  const day = `${date.getUTCDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function normalizeDateInput(value?: string | null) {
  const parsed = parseDateInput(value)
  return parsed ? formatDateInput(parsed) : ''
}

function toNumberOr(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value))
}
