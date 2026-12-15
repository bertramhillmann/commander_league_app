import { createError } from 'h3'
import { cardCatalogDatabase } from './cardCatalog'
import { formatCardName } from './playerData'
import { cardNameCatalog } from './scryfallCatalog.mjs'
import type { ShopCardConfig, ShopCards, ShopItem } from '~/utils/shopOptions'

// The single cards in the shop, edited on the admin page "Shop". They stay on the
// server: which cards a later season brings is a surprise, so pages get the released
// cards from /api/shop/cards, and no more than a count for the others. Only admins
// can read the whole list (/api/admin/shop).

const DEFAULT_SHOP_CARD_COST = 120
const MAX_SHOP_CARDS = 500
const MAX_SEASON = 99

const GUILDS = ['Azorius', 'Dimir', 'Rakdos', 'Gruul', 'Selesnya', 'Orzhov', 'Izzet', 'Golgari', 'Boros', 'Simic']

/** The cards until an admin saves a list of their own. */
const DEFAULT_SHOP_CARDS: ShopCardConfig[] = [
  { season: 1, cards: [...GUILDS.map((guild) => `${guild} Cluestone`), 'Evolving Wilds'] },
  { season: 2, cards: [...GUILDS.map((guild) => `${guild} Locket`), 'Terramorphic Expanse'] },
  { season: 3, cards: GUILDS.map((guild) => `${guild} Signet`) },
].flatMap(({ season, cards }) => cards.map((name) => ({ name, cost: DEFAULT_SHOP_CARD_COST, season })))

/** The card list of the stored league settings. An empty list is a list too: no single cards. */
export function storedShopCards(settings: { shopCards?: ShopCardConfig[] } | null | undefined): ShopCardConfig[] {
  const cards = settings?.shopCards
  return (Array.isArray(cards) ? cards : DEFAULT_SHOP_CARDS).map(({ name, cost, season }) => ({ name, cost, season }))
}

/** Which card it is, for purchases: a card keeps it when its price or season changes, or when it comes back. */
function shopCardType(name: string) {
  return `card:${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}` as const
}

function shopCardItem({ name, cost, season }: ShopCardConfig): ShopItem {
  const type = shopCardType(name)
  return {
    id: type,
    name,
    description: 'One copy for your cardpool. Every player can buy it once.',
    cost,
    category: 'card',
    purchaseType: type,
    release: { season, date: '' },
  }
}

export function getShopCards(cards: ShopCardConfig[], startedSeasons: number): ShopCards {
  const bySeason = new Map<number, ShopCardConfig[]>()
  for (const card of cards) bySeason.set(card.season, [...(bySeason.get(card.season) ?? []), card])
  const seasons = [...bySeason].sort(([left], [right]) => left - right)
  return {
    released: seasons
      .filter(([season]) => season <= startedSeasons)
      .map(([season, list]) => ({ season, items: list.map(shopCardItem) })),
    upcoming: seasons
      .filter(([season]) => season > startedSeasons)
      .map(([season, list]) => ({ season, count: list.length })),
  }
}

/** A card on sale now. One of a later season is as unknown as one the shop never has. */
export function getReleasedShopCard(cards: ShopCardConfig[], purchaseType: string, startedSeasons: number) {
  return getShopCards(cards, startedSeasons).released
    .flatMap(({ items }) => items)
    .find((item) => item.purchaseType === purchaseType) ?? null
}

/**
 * The list an admin sent, checked: every price and season valid, every card once, and
 * every name one Scryfall knows, in its spelling. Names already in the stored list are
 * not looked up again, so prices can be changed while Scryfall cannot be reached.
 */
export async function parseShopCards(value: unknown, stored: ShopCardConfig[]): Promise<ShopCardConfig[]> {
  const fail = (statusMessage: string, statusCode = 400) => createError({ statusCode, statusMessage })
  if (!Array.isArray(value)) throw fail('The card list is missing.')
  if (value.length > MAX_SHOP_CARDS) throw fail(`The shop holds at most ${MAX_SHOP_CARDS} single cards.`)

  const cards = value.map((entry): ShopCardConfig => {
    const name = typeof entry?.name === 'string' ? formatCardName(entry.name) : ''
    if (!name) throw fail('Every single card needs a name.')
    if (!Number.isInteger(entry.season) || entry.season < 1 || entry.season > MAX_SEASON) throw fail(`Choose a season for ${name}.`)
    return { name, cost: parseShopPrice(entry.cost, name), season: entry.season }
  })

  const known = new Map(stored.map((card) => [card.name.toLowerCase(), card.name]))
  if (cards.some((card) => !known.has(card.name.toLowerCase()))) {
    const catalog = await cardNameCatalog(await cardCatalogDatabase()).catch(() => null)
    if (!catalog) throw fail('New card names cannot be checked right now: Scryfall does not answer. Please try again shortly.', 503)
    const names = catalog.names as string[]
    // Front faces first: a card that is really called that replaces them.
    for (const name of names) if (name.includes(' // ')) known.set(name.split(' // ')[0]!.toLowerCase(), name)
    for (const name of names) known.set(name.toLowerCase(), name)
  }
  const unknown = cards.filter((card) => !known.has(card.name.toLowerCase())).map((card) => card.name)
  if (unknown.length) throw fail(`No Magic card is called: ${unknown.join(', ')}`)

  const seen = new Set<string>()
  return cards.map((card) => {
    const name = known.get(card.name.toLowerCase())!
    if (seen.has(shopCardType(name))) throw fail(`${name} is in the list twice. Every card can be sold once per player.`)
    seen.add(shopCardType(name))
    return { ...card, name }
  })
}

export function parseShopPrice(value: unknown, what: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw createError({ statusCode: 400, statusMessage: `Enter a price for ${what}.` })
  }
  return Math.round(value * 1000) / 1000
}
