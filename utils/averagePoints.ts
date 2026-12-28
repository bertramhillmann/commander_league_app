// Game points are stored and calculated on a 0–1.2 scale, and averages and season
// scores are shown on that scale too, to three decimals (0.566).
// Only use these for output: ratings, tiers and sorting work on the raw values.

export function toDisplayPoints(value: number): number {
  return Math.round(value * 1000) / 1000
}

export function formatAveragePoints(value: number | null | undefined): string {
  return (typeof value === 'number' && Number.isFinite(value) ? value : 0).toFixed(3)
}
