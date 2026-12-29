/** A deck as the player it was shared with sees it, once (server/utils/deckShares). */
export interface SharedDeck {
  /** Internal name of its owner. */
  owner: string
  label: string
  commander: string
  groups: Array<{
    name: string
    count: number
    cards: Array<{ name: string, quantity: number, image?: string }>
  }>
}
