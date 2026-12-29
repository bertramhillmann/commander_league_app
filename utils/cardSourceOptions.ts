import type { CardPrinting, CardSource, CardpoolDeck } from '~/utils/cardpool'
import type { DraftEventKind, DraftLockedSet } from '~/utils/leagueEvents'

/** The source a player picked for cards they add (scanner, pasted list). */
export interface CardSourceChoice {
  kind: CardSource
  /** kind 'looster': the purchase the cards came out of. */
  purchaseId?: string
  /** kind 'initial': these were the last cards of the starting set. */
  finalize?: boolean
  /** kind 'draft' (Event-Set): the league draft or sealed event the boosters came from. */
  eventId?: string
  /** The set the cards come from, when known (a Looster's, the starting set's, the event's or typed for it): the scanner expects its cards. */
  set?: string
  setName?: string
}

/** A league draft or sealed event that has begun, with the player's Event-Set boosters of it. */
export interface EventSetOption {
  id: string
  kind: DraftEventKind
  date: string
  set: string
  setName: string
  /** Boosters the player added as this event's Event-Set so far. */
  boostersAdded: number
  /** Boosters this event's Event-Set holds (set per event by the admins; 6 by default). */
  boosters: number
}

/** What the source dialog offers: the player's Loosters, and their starting set while it is open. */
export interface CardSourceOptions {
  loosters: Array<{ id: string, set: string, setName: string, date: string, cards: number }>
  /** Events the player can add an Event-Set for, latest first. */
  events?: EventSetOption[]
  initialSet: {
    open: boolean
    set: string
    setName: string
    /** The starting display the player chose: every addition is its next booster. */
    display?: { boosters: number, boostersAdded: number, playBoosters: boolean }
    /** Starter sets are configured, and the player has not chosen their display yet. */
    needsDisplay?: boolean
  }
  /** The shop setting: Loosters, drafts and starting sets only from sets that were once Standard legal. */
  standardSetsOnly?: boolean
  /** Sets whose league draft is still to come: no cards of them count yet (utils/leagueEvents). */
  draftLockedSets?: DraftLockedSet[]
}

/** A player's starting set, as the dashboard lists it before the first games. */
export interface InitialSetSummary {
  playerName: string
  set: string
  setName: string
  /** Copies added as the starting set. */
  cards: number
  finalized: boolean
  /** The chosen starting display, if any: its size and the boosters added. */
  boosters?: number
  boostersAdded?: number
  expectedCards?: number
}

/**
 * The starting set can be scanned from the day before the first season starts
 * until the first games are played. Without season dates, as long as no games
 * are played. `firstSeasonStartMs` is the start of Season 1 (local midnight).
 */
export function initialSetWindowOpen(firstSeasonStartMs: number | null, gamesPlayed: number, now = Date.now()) {
  if (gamesPlayed > 0) return false
  if (firstSeasonStartMs === null) return true
  return now >= firstSeasonStartMs - 86_400_000
}

/** A deck from Archidekt, Moxfield or a list, checked against the cardpool before it is imported. */
export interface ExternalDeckCheck {
  name?: string
  commanders: string[]
  /** Cards of the list (main deck and commanders) in the cardpool already. */
  owned: number
  /** Cards of the list (main deck and commanders) the cardpool lacks. */
  missing: Array<{ name: string, quantity: number, printing?: CardPrinting }>
  /** Maybeboard cards the cardpool lacks, and sideboard cards: left out. */
  skipped: number
}

export interface ExternalDeckResult {
  ok: true
  check: ExternalDeckCheck
  /** Only after commit. */
  deck?: CardpoolDeck
  /** Missing cards added to the cardpool as irregular. */
  added?: number
  /** Missing cards left out of the deck. */
  dropped?: number
}
