// Game points are stored and calculated on a 0–1.2 scale. Averages and season
// scores are shown × 1000 as whole numbers, so they read like Looster Points.
// Only use these for output: ratings, tiers and sorting work on the raw values.

export const AVERAGE_POINTS_DISPLAY_SCALE = 1000

export function toDisplayPoints(value: number): number {
  return Math.round(value * AVERAGE_POINTS_DISPLAY_SCALE)
}

export function formatAveragePoints(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(toDisplayPoints(value)) : '0'
}
