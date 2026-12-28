import type { CardPrinting } from './cardpool'

/** Cards one wantlist may hold. */
export const MAX_WANTLIST_CARDS = 500

/** Who has a card on someone's wantlist (their own wantlist only). */
export interface WantlistOwner {
  playerName: string
  quantity: number
  inDeck?: boolean
  reserved?: boolean
}

export interface WantlistEntry {
  name: string
  printing?: CardPrinting
  addedAt?: string
  /** Own wantlist: the other players who own the card. */
  owners?: WantlistOwner[]
  /** Own wantlist: you own a copy by now. Someone else's: how many copies you own. */
  quantity?: number
  /** Someone else's wantlist: one of your decks plays the card (an offer would take it out). */
  inDeck?: boolean
  /** Someone else's wantlist: the card is on one of your Maybeboards. */
  reserved?: boolean
}

/**
 * A player's wantlist. Their own: every card, with who owns it. Someone
 * else's: only the cards on it that the viewer owns, to offer them.
 */
export interface WantlistResponse {
  playerName: string
  isOwner: boolean
  cards: WantlistEntry[]
  /** Own wantlist: the active players, so owners get the same colours as on the Cardpool page. */
  players?: string[]
}
