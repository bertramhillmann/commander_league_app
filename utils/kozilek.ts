/**
 * THE GREAT DISTORTION (unlock 'kozilek', composables/unlocks/useKozilek): letters of KOZILEK go missing from
 * the app, one more with every page change.
 */

/** Of the app loads of a signed-in player, how many bring it. */
export const KOZILEK_CHANCE = 1 / 100
/** The letters in the order they go: each letter of KOZILEK once. */
export const DISTORTED_LETTERS = [...new Set('KOZILEK')]
/** Page changes after all letters are gone that are forgiven; the next one ends it. */
export const DISTORTION_GRACE = 1

/** Matches the first `count` letters (either case); null for none. */
export function distortionPattern(count: number): RegExp | null {
  const letters = DISTORTED_LETTERS.slice(0, count)
  return letters.length ? new RegExp(`[${letters.join('')}]`, 'gi') : null
}

/** What the input box takes: "kozilek", any case. */
export const isKozilek = (text: string) => text.trim().toLowerCase() === 'kozilek'
