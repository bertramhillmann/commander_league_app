import { formatPodDiff, type PlayerRatingBreakdownKey, type RatingBreakdownEntry } from '~/composables/usePlayerRating'
import type { PlayerRatingConfig } from '~/utils/leagueSettings'
import { RATING_FACTOR_COLORS } from '~/utils/ratingFactorColors'

// The Player Rating as points per factor, as the standings hover, the profile hover
// and the player cards show it: what each factor adds to the rating, out of the most it can add.

export const RATING_FACTOR_LABELS: Array<{ key: PlayerRatingBreakdownKey, label: string }> = [
  { key: 'recentPerformance', label: 'Recent' },
  { key: 'allTimePerformance', label: 'All-time' },
  { key: 'seasonPoints', label: 'Season points' },
  { key: 'winRate', label: 'Win rate' },
  { key: 'commanderMMRContext', label: 'Pod diff' },
  { key: 'averageCommanderMMR', label: 'Average commander MMR' },
  { key: 'activityPoints', label: 'Activity' },
  { key: 'clutch', label: 'Finishes vs stronger players' },
  { key: 'commanderDiversity', label: 'Diversity' },
]

export type RatingFactorPoints = {
  key: PlayerRatingBreakdownKey
  label: string
  color: string
  value: number
  maxValue: number
}

export type RatingBreakdown = Partial<Record<PlayerRatingBreakdownKey, RatingBreakdownEntry>>

const r3 = (value: number) => Math.round(value * 1000) / 1000

export function ratingFactorWeight(rating: PlayerRatingConfig, key: PlayerRatingBreakdownKey) {
  // The activity factor is weighted under its old name, commanderPoints.
  return (key === 'activityPoints' ? rating.weights.commanderPoints : rating.weights[key]) ?? 0
}

/** Every factor with weight, largest share first. Empty without a breakdown. */
export function ratingFactorPoints(
  breakdown: RatingBreakdown | null | undefined,
  gamesPlayed: number,
  rating: PlayerRatingConfig,
): RatingFactorPoints[] {
  if (!breakdown) return []

  const totalFactorWeight = Object.values(rating.weights).reduce((sum, weight) => sum + weight, 0) || 1
  const confidenceMultiplier = Math.min(1, Math.max(0.45, gamesPlayed / 12))
  const ratingSpan = Math.max(0, rating.maxRating - rating.minRating)

  return RATING_FACTOR_LABELS
    .filter(entry => ratingFactorWeight(rating, entry.key) > 0)
    .map(entry => ({
      ...entry,
      color: RATING_FACTOR_COLORS[entry.key],
      value: r3(((breakdown[entry.key]?.weightedContribution ?? 0) / totalFactorWeight) * confidenceMultiplier / 100 * ratingSpan),
      maxValue: r3((ratingFactorWeight(rating, entry.key) / totalFactorWeight) * ratingSpan),
    }))
    .sort((left, right) => right.maxValue - left.maxValue || left.label.localeCompare(right.label))
}

export const POD_DIFF_TITLE = 'Pod diff: starts at 0; every game adds the placements finished above the one commander MMR predicted against the pod, or takes those below it'

/**
 * "Pod diff" as the player cards and the profile show it: the running sum itself,
 * with what it adds to the rating in the hover. Null without a breakdown.
 */
export function podDiffSummary(
  breakdown: RatingBreakdown | null | undefined,
  gamesPlayed: number,
  rating: PlayerRatingConfig,
): { value: string, title: string } | null {
  const entry = breakdown?.commanderMMRContext
  if (!entry || gamesPlayed <= 0) return null
  const points = ratingFactorPoints(breakdown, gamesPlayed, rating).find(row => row.key === 'commanderMMRContext')
  return {
    value: formatPodDiff(entry.rawValue),
    title: points
      ? `${POD_DIFF_TITLE} (${Math.round(points.value)} of ${Math.round(points.maxValue)} rating points)`
      : POD_DIFF_TITLE,
  }
}
