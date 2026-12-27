/**
 * - cards.irregular-added: a player added cards from outside the league (they wait for an admin)
 * - cards.event-set-added: a player added a booster of a league draft or sealed event (an
 *   Event-Set); its cards wait for an admin like irregular ones
 * - cards.initial-overshoot: a player added more cards as their starting set than their
 *   booster display holds; the extra copies are irregular until an admin decides
 * - cards.removed: a player took cards out of their cardpool by hand
 */
export type AdminLogKind = 'cards.irregular-added' | 'cards.event-set-added' | 'cards.initial-overshoot' | 'cards.removed'

/** Where irregular cards came in: the scanner, a pasted or linked list, or a deck import. */
export type AdminLogVia = 'scan' | 'import' | 'deck-import'

/** What an admin decided about an irregular card: it stays (confirmed) or leaves the cardpool (declined). */
export type AdminLogReview = 'confirmed' | 'declined'

export const ADMIN_LOG_KINDS: AdminLogKind[] = ['cards.irregular-added', 'cards.event-set-added', 'cards.initial-overshoot', 'cards.removed']

export const ADMIN_LOG_KIND_LABELS: Record<AdminLogKind, string> = {
  'cards.irregular-added': 'Irregular cards added',
  'cards.event-set-added': 'Event-Set added',
  'cards.initial-overshoot': 'Starting display overshot',
  'cards.removed': 'Cards removed',
}

/** Kinds whose cards wait for an admin to confirm or decline them. */
export const REVIEWABLE_LOG_KINDS: AdminLogKind[] = ['cards.irregular-added', 'cards.event-set-added', 'cards.initial-overshoot']

export function isReviewableLogKind(kind: AdminLogKind) {
  return REVIEWABLE_LOG_KINDS.includes(kind)
}

export const ADMIN_LOG_VIA_LABELS: Record<AdminLogVia, string> = {
  scan: 'card scanner',
  import: 'list import',
  'deck-import': 'deck import',
}

export interface AdminLogCard {
  name: string
  quantity: number
  /** Decided by an admin: who, and when (ISO). */
  review?: { status: AdminLogReview, by: string, at: string }
  /** Irregular entries: copies of this card still irregular in the player's cardpool now. */
  irregularNow?: number
}

export interface AdminLogEntry {
  id: string
  kind: AdminLogKind
  player: string
  cards: AdminLogCard[]
  via?: AdminLogVia
  decks?: string[]
  /** Overshoot entries: the starting display's size, for the admin. */
  display?: AdminLogDisplay
  /** Event-Set entries: the event, and which of its boosters this was. */
  eventSet?: AdminLogEventSet
  createdAt: string
}

export interface AdminLogDisplay {
  set: string
  setName: string
  boosters: number
  expectedCards: number
}

export interface AdminLogEventSet {
  eventId: string
  /** The event as the source names it, e.g. "Draft · Foundations (FDN) · 13 Mar 2027". */
  label: string
  booster: number
  boosters: number
}

/** "3× Sol Ring, Mana Crypt": the cards of an entry in one line. */
export function describeLogCards(cards: Array<{ name: string, quantity: number }>, max = cards.length) {
  const shown = cards.slice(0, max).map((card) => (card.quantity > 1 ? `${card.quantity}× ${card.name}` : card.name))
  const rest = cards.length - shown.length
  return rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(', ')
}
