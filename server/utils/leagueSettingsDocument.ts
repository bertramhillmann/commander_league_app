import type { LeagueSettingsDocument, PlayerRatingWeights } from '~/utils/leagueSettings'
import { normalizeLeagueEvents } from '~/utils/leagueEvents'
import { normalizeBannedSets, normalizeDateInput, normalizeLeagueYear, normalizeRatingExceptionsMap, PLAYER_RATING_WEIGHT_KEYS } from '~/utils/leagueSettings'
import { normalizeStarterSets } from '~/utils/starterSets'

type StoredSettings = {
  points?: unknown
  playerRating?: any
  standings?: any
  shop?: any
  starter?: any
  dates?: any
  demo?: any
  ratingExceptions?: unknown
  bannedSets?: unknown
  joining?: any
}

/**
 * The settings document as the app reads it. Older documents can still hold fields of
 * retired systems (classic standings, commander levels, achievements); they are dropped here.
 */
export function toPublicSettings(doc: StoredSettings): LeagueSettingsDocument {
  const playerRating = doc.playerRating ? { ...doc.playerRating } : undefined
  if (playerRating) {
    delete playerRating.simpleMmr
    if (playerRating.weights) playerRating.weights = pickWeights(playerRating.weights)
  }
  const seasonalRanking = doc.standings?.seasonalRanking

  return {
    points: (doc.points as LeagueSettingsDocument['points']) ?? undefined,
    playerRating,
    standings: seasonalRanking ? { seasonalRanking } : undefined,
    shop: doc.shop ?? undefined,
    starter: doc.starter
      ? { sets: normalizeStarterSets(doc.starter.sets), leagueStart: doc.starter.leagueStart === true }
      : undefined,
    dates: doc.dates ? normalizeLeagueEvents(doc.dates) : undefined,
    demo: doc.demo
      ? { enabled: doc.demo.enabled === true, year: normalizeLeagueYear(doc.demo.year) }
      : undefined,
    ratingExceptions: doc.ratingExceptions ? normalizeRatingExceptionsMap(doc.ratingExceptions) : undefined,
    bannedSets: doc.bannedSets ? normalizeBannedSets(doc.bannedSets) : undefined,
    joining: typeof doc.joining?.firstGameUntil === 'string'
      ? { firstGameUntil: normalizeDateInput(doc.joining.firstGameUntil) }
      : undefined,
  }
}

function pickWeights(weights: Record<string, unknown>): Partial<PlayerRatingWeights> {
  return Object.fromEntries(
    PLAYER_RATING_WEIGHT_KEYS
      .filter((key) => typeof weights[key] === 'number')
      .map((key) => [key, weights[key] as number]),
  )
}
