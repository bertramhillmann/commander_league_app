import { cardCatalogDatabase } from './cardCatalog'
import { normalizeStoredCards } from './cardpoolCards'
import { cardKey, lookupCardPrices } from './scryfallCatalog.mjs'
import { isFreeBasicLand, type CardPrinting } from '~/utils/cardpool'

export type PricedCard = { name: string, printing?: CardPrinting, foil?: boolean }

const nameOnly = (name: string, foil?: boolean) => ({ name, id: undefined, setCode: undefined, foil })

// cardKey does not know foil: a card's foil and non-foil price must not share a cache entry.
const priceKey = (item: { name: string, id: string | undefined, setCode: string | undefined, foil?: boolean }) =>
  cardKey(item) + (item.foil ? '|foil' : '')

/**
 * Each card's market price in cents: Cardmarket's trend price of its printing, as Scryfall
 * has it (non-foil unless the card is flagged `foil`, which gets the foil price; language
 * and condition are not known). A card without a printing gets its preferred printing's
 * price; null where the catalog has no price.
 */
export async function cardPricesInCents(cards: PricedCard[]): Promise<Array<number | null>> {
  if (!cards.length) return []
  const identifiers = cards.map((card) => ({
    name: card.name,
    id: card.printing?.id || undefined,
    setCode: card.printing?.set || undefined,
    foil: card.foil === true,
  }))
  const db = await cardCatalogDatabase()
  const unique = [...new Map(identifiers.map((item) => [priceKey(item), item])).values()]
  const prices: Array<number | null> = await lookupCardPrices(db, unique)
  const byKey = new Map(unique.map((item, index) => [priceKey(item), prices[index]]))
  // A printing the catalog has no price for (a Looster's bonus-sheet card under the Looster's
  // set, a printing not loaded yet): the card's preferred printing stands in.
  const fallback = [...new Map(unique.filter((item, index) => prices[index] === null && (item.id || item.setCode))
    .map((item) => [priceKey(nameOnly(item.name, item.foil)), nameOnly(item.name, item.foil)])).values()]
  const fallbackPrices: Array<number | null> = fallback.length ? await lookupCardPrices(db, fallback) : []
  const byName = new Map(fallback.map((item, index) => [priceKey(item), fallbackPrices[index]]))
  for (const item of unique) {
    if (byKey.get(priceKey(item)) === null) byKey.set(priceKey(item), byName.get(priceKey(nameOnly(item.name, item.foil))) ?? null)
  }
  return identifiers.map((item) => {
    const price = byKey.get(priceKey(item))
    return typeof price === 'number' ? Math.round(price * 100) : null
  })
}

/** The cards' summed price in cents; cards without a price count as nothing. */
export async function cardsValueInCents(cards: PricedCard[]) {
  return (await cardPricesInCents(cards)).reduce<number>((sum, price) => sum + (price ?? 0), 0)
}

/**
 * A stored cardpool's value in cents: every copy, without the free basic lands and
 * irregular copies still waiting for an admin. A foil copy counts at its foil price.
 */
export async function cardpoolValueInCents(...pools: unknown[]) {
  const copies = pools.flatMap((cards) => normalizeStoredCards(cards))
    .filter((card) => !card.irregular && !isFreeBasicLand(card.name))
  return cardsValueInCents(copies)
}
