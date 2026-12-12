import type { LeagueSettingsDocument, PlayerRatingWeights } from '~/utils/leagueSettings'
import { PLAYER_RATING_WEIGHT_KEYS } from '~/utils/leagueSettings'

type StoredSettings = {
  points?: unknown
  playerRating?: any
  standings?: any
  shop?: any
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
  }
}

function pickWeights(weights: Record<string, unknown>): Partial<PlayerRatingWeights> {
  return Object.fromEntries(
    PLAYER_RATING_WEIGHT_KEYS
      .filter((key) => typeof weights[key] === 'number')
      .map((key) => [key, weights[key] as number]),
  )
}
