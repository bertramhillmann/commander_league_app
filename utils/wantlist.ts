import type { CardPrinting } from './cardpool'

/** Cards one wantlist may hold. */
export const MAX_WANTLIST_CARDS = 500

/** Loosters of one set a player has to have opened for all its cards to be wanted, owned by someone or not. */
export const WANTED_SET_LOOSTERS = 3

/** Every card a player can put on their wantlist. */
export interface WantableCards {
  /** In another player's cardpool. */
  owned: string[]
  /** Sets a player opened WANTED_SET_LOOSTERS Loosters of, with all their cards. */
  sets: { name: string, cards: string[] }[]
}

export interface WantlistAdded {
  /** The names on the wantlist now. */
  cards: string[]
  /** The card asked for, in its own spelling. */
  card: string
  /** False when it was on the wantlist already. */
  added: boolean
  /** Name of the opened set it is in, when no other player owns it. */
  set?: string
}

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

/** The signed-in player's cards that are on other players' wantlists. */
export interface WantedByOthers {
  /** cardNameKey → the active players who want that card, by name. */
  cards: Record<string, string[]>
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
