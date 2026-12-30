import { formatEuro } from './prizePoolDebt'

/** What one L-Point is worth when card values are compared: a 300 L Looster as 4,50 €. */
export const L_POINT_CENTS = 450 / 300

/** L-Points in cents, at L_POINT_CENTS. */
export function lPointsInCents(points: number) {
  return Math.round(points * L_POINT_CENTS)
}

/** Cents as "12,34 €". */
export function formatValueCents(cents: number) {
  return formatEuro(cents / 100)
}

/** A market value, which is only ever an estimate: "~12,34 €". */
export function formatApproxCents(cents: number) {
  return `~${formatValueCents(cents)}`
}
