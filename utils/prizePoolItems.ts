import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/** One player's part of an item several players paid for together. */
export interface PrizePoolShare {
  playerName: string
  amountEuro: number
}

/**
 * The language a product is printed in: German and English sell for different
 * prices on Cardmarket, so the same card in both is two products.
 */
export type PrizePoolLanguage = 'en' | 'de'
export const PRIZE_POOL_LANGUAGES: Record<PrizePoolLanguage, string> = { en: 'English', de: 'German' }

export function normalizePrizePoolLanguage(value: unknown): PrizePoolLanguage {
  return value === 'de' ? 'de' : 'en'
}

/** One item may cost at most 199,99 €: nothing of 200 € or more goes into the pool. */
export const MAX_PRIZE_POOL_ITEM_CENTS = 19_999

export interface PrizePoolItemRecord {
  id: string
  /** Who contributed it; for a shared item the first of them (see shares). */
  playerName: string
  description: string
  priceEuro: number
  /** English unless an admin chose German. */
  language: PrizePoolLanguage
  date: string
  createdAt: string
  /** Set when several players contributed it together: two or more, adding up to priceEuro. */
  shares?: PrizePoolShare[]
}

type Contributed = Pick<PrizePoolItemRecord, 'playerName' | 'priceEuro' | 'shares'>

/** Who paid how much of an item: its shares, or all of it by the one player. */
export function itemContributions(item: Contributed): PrizePoolShare[] {
  return item.shares?.length ? item.shares : [{ playerName: item.playerName, amountEuro: Number(item.priceEuro ?? 0) }]
}

/** Euro each player (by name key) contributed to the prize pool, shared items by share. */
export function contributedEuroByPlayer(items: Contributed[]) {
  const totals = new Map<string, number>()
  for (const { playerName, amountEuro } of items.flatMap(itemContributions)) {
    const key = normalizeDeckIdentityKey(playerName)
    totals.set(key, (totals.get(key) ?? 0) + amountEuro)
  }
  return totals
}

/** "Birt", or "Birt, Franz" for a shared item. */
export function contributorLabel(item: Contributed, displayName: (name: string) => string) {
  return itemContributions(item).map((share) => displayName(share.playerName)).join(', ')
}
