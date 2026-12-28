import type { StarterSet, StarterSetView } from '~/utils/starterSets'
import { cardsPerBooster, expectedStarterCards } from '~/utils/starterSets'

// Helpers of the introduction (/introduction), the one page of the app in German besides the rules.

/** "11. Januar" */
export function germanDay(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', timeZone: 'UTC' })
}

export function germanNumber(value: number, digits = 1) {
  return value.toLocaleString('de-DE', { maximumFractionDigits: digits })
}

/** "+99" / "−33", with a real minus sign. */
export function signed(value: number, digits = 0) {
  return `${value > 0 ? '+' : value < 0 ? '−' : '±'}${germanNumber(Math.abs(value), digits)}`
}

/**
 * The starter sets as the carousel shows them, from the public league settings.
 * Only covers an admin chose: looking up card art needs an account (api/starter/sets).
 */
export function introductionSets(sets: StarterSet[]): StarterSetView[] {
  return sets.map(set => ({
    ...set,
    cardsPerBooster: cardsPerBooster(set.playBoosters),
    expectedCards: expectedStarterCards(set.boosters, set.playBoosters),
    coverUrl: set.cover ?? '',
  }))
}
