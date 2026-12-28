/**
 * The booster displays players may start the league with (admin settings,
 * "Allowed Starter Sets"). A player picks one; every booster they add counts
 * down the display, and the display's card count (boosters × cards per
 * booster) is what their starting set may hold before an admin has to confirm
 * the rest.
 */

/** A Draft Booster holds 15 cards, a Play Booster 14. */
export const CARDS_PER_DRAFT_BOOSTER = 15
export const CARDS_PER_PLAY_BOOSTER = 14
/** A booster display, Draft or Play: 36 boosters. */
export const DEFAULT_DISPLAY_BOOSTERS = 36
export const MAX_DISPLAY_BOOSTERS = 100

export interface StarterSet {
  /** Scryfall set code, lower case. */
  set: string
  /** The set's name, as Scryfall gives it. */
  name: string
  /** Boosters in the display. */
  boosters: number
  /** Play Boosters (14 cards); otherwise Draft Boosters (15 cards). */
  playBoosters: boolean
  /** Optional cover picture (URL) in place of the art found on Scryfall. */
  cover?: string
}

/** A starter set as the carousel shows it. */
export interface StarterSetView extends StarterSet {
  cardsPerBooster: number
  expectedCards: number
  /** The cover: the admin's picture, else card art from the set. Empty when none was found. */
  coverUrl: string
  /** Whose art the cover is, when it is card art from Scryfall. */
  coverCredit?: { card: string, artist: string }
}

/** A player's starting display: what they chose and how far they are. */
export interface StarterStatus {
  /** The admin setting "Start the league": players see only their starting display until it is complete. */
  leagueStart: boolean
  /** Starter sets are configured: a starting display has to be chosen before cards are added as the starting set. */
  required: boolean
  /** The chosen display; null before the player chose one. */
  display: null | {
    set: string
    setName: string
    boosters: number
    playBoosters: boolean
    cardsPerBooster: number
    expectedCards: number
    boostersAdded: number
  }
  /** Copies in the cardpool from the starting set (overshoot copies waiting for an admin included). */
  cards: number
  finalized: boolean
}

export function cardsPerBooster(playBoosters: boolean) {
  return playBoosters ? CARDS_PER_PLAY_BOOSTER : CARDS_PER_DRAFT_BOOSTER
}

export function expectedStarterCards(boosters: number, playBoosters: boolean) {
  return Math.max(0, Math.round(boosters)) * cardsPerBooster(playBoosters)
}

/** "Play Boosters" / "Draft Boosters", singular for one. */
export function boosterKindLabel(playBoosters: boolean, count = 2) {
  return `${playBoosters ? 'Play' : 'Draft'} Booster${count === 1 ? '' : 's'}`
}

/** Starter sets as stored: valid codes only, each once, booster counts in range. */
export function normalizeStarterSets(raw: unknown): StarterSet[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const sets: StarterSet[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const value = entry as Record<string, unknown>
    const set = typeof value.set === 'string' ? value.set.trim().toLowerCase() : ''
    if (!/^[a-z0-9]{2,6}$/.test(set) || seen.has(set)) continue
    seen.add(set)
    const boosters = typeof value.boosters === 'number' && Number.isFinite(value.boosters)
      ? Math.min(MAX_DISPLAY_BOOSTERS, Math.max(1, Math.round(value.boosters)))
      : DEFAULT_DISPLAY_BOOSTERS
    const cover = typeof value.cover === 'string' && /^https:\/\/\S+$/i.test(value.cover.trim()) ? value.cover.trim() : ''
    sets.push({
      set,
      name: typeof value.name === 'string' ? value.name.trim() : '',
      boosters,
      playBoosters: value.playBoosters !== false,
      ...(cover ? { cover } : {}),
    })
  }
  return sets
}
