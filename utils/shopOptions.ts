import { leagueDayStart } from '~/utils/timeZone'
import {
  buildLeagueSeasonRanges,
  DEFAULT_COMMANDER_SLOT_2_COST,
  DEFAULT_COMMANDER_SLOT_2_RELEASE,
  DEFAULT_COMMANDER_SLOT_3_COST,
  DEFAULT_COMMANDER_SLOT_3_RELEASE,
  hasActiveSeasons,
  normalizeShopRelease,
  type LeagueSettingsDocument,
  type ResolvedLeagueSettings,
  type ShopRelease,
} from '~/utils/leagueSettings'

export type ShopItemCategory = 'booster' | 'upgrade' | 'card'

/** Stored as a purchase's type. Single cards have one each, so a player buys every card once. */
export type ShopPurchaseType = 'looster' | 'commander_slot_2' | 'commander_slot_3' | `card:${string}`

export interface ShopItem {
  id: string
  name: string
  description: string
  cost: number
  category: ShopItemCategory
  purchaseType: ShopPurchaseType
  release: ShopRelease
}

/** A single card as admins set it up (admin settings, "Shop"). */
export interface ShopCardConfig {
  name: string
  cost: number
  season: number
}

/** Everything the admin page "Shop" edits. */
export interface AdminShopSettings {
  shop: ResolvedLeagueSettings['shop']
  cards: ShopCardConfig[]
  /** Players the automatic Looster price counts (server/utils/loosterCost.ts). */
  playerCount: number
}

/** The single cards as pages get them (/api/shop/cards): on sale, and shown already for later seasons. */
export interface ShopCards {
  released: Array<{ season: number, items: ShopItem[] }>
  upcoming: Array<{ season: number, items: ShopItem[] }>
}

/** Boosters and upgrades. The single cards are in server/utils/shopCards.ts. */
export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'looster',
    name: 'Looster',
    description: 'A sealed Magic booster from the multiverse. Open it to discover new cards and grow the league card pool.',
    cost: 0,
    category: 'booster',
    purchaseType: 'looster',
    release: { season: 1, date: '' },
  },
  {
    id: 'commander_slot_2',
    name: 'Second Game Changer / Combo Slot',
    description: 'Unlock a second slot for every commander you own.',
    cost: DEFAULT_COMMANDER_SLOT_2_COST,
    category: 'upgrade',
    purchaseType: 'commander_slot_2',
    release: DEFAULT_COMMANDER_SLOT_2_RELEASE,
  },
  {
    id: 'commander_slot_3',
    name: 'Third Game Changer / Combo Slot',
    description: 'Unlock a third slot for every commander you own.',
    cost: DEFAULT_COMMANDER_SLOT_3_COST,
    category: 'upgrade',
    purchaseType: 'commander_slot_3',
    release: DEFAULT_COMMANDER_SLOT_3_RELEASE,
  },
]

/** Single cards each player can buy only once; every other card can be bought again and again. */
const ONCE_ONLY_SHOP_CARDS = new Set(['the prismatic piper'])

export function isOnceOnlyShopCard(name: string) {
  return ONCE_ONLY_SHOP_CARDS.has(name.trim().toLowerCase())
}

/** What a stored purchase was: a Looster (also imported ones of any other type), an upgrade or a single card. */
export function purchaseCategory(type: string | undefined): ShopItemCategory {
  if (type?.startsWith('card:')) return 'card'
  return SHOP_ITEMS.find((item) => item.purchaseType === type)?.category ?? 'booster'
}

export const PURCHASE_CATEGORY_LABELS: Record<ShopItemCategory, string> = {
  booster: 'Looster',
  upgrade: 'Commander slot',
  card: 'Single card',
}

/** The season from which every deck has its free game changer / combo slot. */
export const FREE_DECK_SLOT_SEASON = 2

/**
 * Whether the free game changer / combo slot is open yet: from the start of
 * Season 2. A league without seasons has nothing to wait for, so it always is.
 */
export function hasFreeDeckSlot(
  settings?: LeagueSettingsDocument | ResolvedLeagueSettings | null,
  now = Date.now(),
) {
  const seasonalRanking = settings && 'seasons' in settings
    ? settings.seasons
    : (settings as LeagueSettingsDocument | null | undefined)?.standings?.seasonalRanking
  if (!hasActiveSeasons(seasonalRanking)) return true
  return getStartedSeasonCount(settings, now) >= FREE_DECK_SLOT_SEASON
}

/** Slots bought in the shop (the second and third slot). */
export function purchasedDeckSlots(purchases: Array<{ type?: string }> | undefined | null) {
  const owned = new Set((purchases ?? []).map((purchase) => purchase.type))
  return SHOP_ITEMS.filter((item) => item.category === 'upgrade' && owned.has(item.purchaseType)).length
}

/**
 * Game changer / combo slots of each of a player's decks: none in Season 1,
 * the free one from Season 2, plus those bought in the shop (from Season 3 and 4).
 */
export function deckSlotCapacity(
  purchases: Array<{ type?: string }> | undefined | null,
  settings: LeagueSettingsDocument | ResolvedLeagueSettings | null | undefined,
  now = Date.now(),
) {
  return (hasFreeDeckSlot(settings, now) ? 1 : 0) + purchasedDeckSlots(purchases)
}

/** Takes the stored settings (server) or the resolved ones (useLeagueSettings), which carry `seasons`. */
export function getStartedSeasonCount(
  settings?: LeagueSettingsDocument | ResolvedLeagueSettings | null,
  now = Date.now(),
) {
  const seasonalRanking = settings && 'seasons' in settings
    ? settings.seasons
    : (settings as LeagueSettingsDocument | null | undefined)?.standings?.seasonalRanking
  if (!hasActiveSeasons(seasonalRanking)) return 1

  return Math.max(
    1,
    buildLeagueSeasonRanges(seasonalRanking).filter((season) => season.startMs <= now).length,
  )
}

export function isShopReleased(
  release: ShopRelease,
  settings?: LeagueSettingsDocument | ResolvedLeagueSettings | null,
  now = Date.now(),
) {
  // Dates begin at midnight German time, like the seasons.
  return release.date
    ? leagueDayStart(release.date) <= now
    : release.season <= getStartedSeasonCount(settings, now)
}

/** "Season 2" or "1 Mar 2027". */
export function shopReleaseLabel(release: ShopRelease) {
  return release.date
    ? new Date(`${release.date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : `Season ${release.season}`
}

/** "the start of Season 2" or "1 Mar 2027", to follow "from" or "until". */
export function shopReleaseMoment(release: ShopRelease) {
  return release.date ? shopReleaseLabel(release) : `the start of ${shopReleaseLabel(release)}`
}

export function getShopItems(settings?: LeagueSettingsDocument | ResolvedLeagueSettings | null, loosterCost = 0): ShopItem[] {
  const shop = settings?.shop
  return SHOP_ITEMS.map((item) => {
    if (item.purchaseType === 'looster') return { ...item, cost: loosterCost }
    const second = item.purchaseType === 'commander_slot_2'
    const release = normalizeShopRelease(second ? shop?.commanderSlot2Release : shop?.commanderSlot3Release, item.release)
    return {
      ...item,
      cost: Number((second ? shop?.commanderSlot2Cost : shop?.commanderSlot3Cost) ?? item.cost),
      release,
      description: `${item.description} Available from ${shopReleaseMoment(release)}.`,
    }
  })
}

export function getShopItemByType(
  purchaseType: string,
  settings?: LeagueSettingsDocument | null,
  loosterCost = 0,
) {
  return getShopItems(settings, loosterCost).find((item) => item.purchaseType === purchaseType) ?? null
}
