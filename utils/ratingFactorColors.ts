import type { PlayerRatingBreakdownKey } from '~/composables/usePlayerRating'

/**
 * One earthy, dark-fantasy palette for the Player Rating factors, shared by the
 * dashboard hover pie, the profile pie and the rating sidebar so a factor keeps
 * the same colour everywhere.
 */
export const RATING_FACTOR_COLORS: Record<PlayerRatingBreakdownKey, string> = {
  recentPerformance: '#d4533f',   // ember
  allTimePerformance: '#9b2420',  // old blood
  seasonPoints: '#d08a2e',        // amber
  winRate: '#e3c47a',             // gilt
  commanderMMRContext: '#6fa3b8', // steel
  averageCommanderMMR: '#34d399', // jade
  activityPoints: '#8f9a5b',      // moss
  clutch: '#b5485e',              // wine
  commanderDiversity: '#9c7bb0',  // faded amethyst
}
