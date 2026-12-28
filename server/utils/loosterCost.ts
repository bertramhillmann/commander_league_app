import { Player } from '../models/Player'
import { DEFAULT_LOOSTER_COST } from '~/utils/leagueSettings'
import { calcAutoLoosterCost } from '~/utils/loosterPoints'

type StoredShop = { loosterCost?: unknown, autoLoosterCost?: unknown } | null | undefined

/** Players who count for the automatic Looster price: the league roster, as missed games use it. */
export function countLeaguePlayers() {
  return Player.countDocuments({})
}

/**
 * The Looster price in L-Points. With `autoLoosterCost` on it follows the number of
 * players (utils/loosterPoints: calcAutoLoosterCost), so it changes when players join;
 * otherwise, and while the league is too small for it, the stored price.
 */
export async function resolveLoosterCost(shop: StoredShop): Promise<number> {
  const stored = Number(shop?.loosterCost)
  const manual = shop?.loosterCost != null && Number.isFinite(stored) ? stored : DEFAULT_LOOSTER_COST
  if (shop?.autoLoosterCost !== true) return manual
  return calcAutoLoosterCost(await countLeaguePlayers()).cost ?? manual
}

/** `shop` with the price players pay now in `loosterCost`. */
export async function withResolvedLoosterCost<T extends StoredShop>(shop: T): Promise<T> {
  if (!shop || shop.autoLoosterCost !== true) return shop
  return { ...shop, loosterCost: await resolveLoosterCost(shop) }
}

/** Public settings as pages get them: with the Looster price players pay now. */
export async function withPlayerLoosterCost<T extends { shop?: StoredShop } | null>(settings: T): Promise<T> {
  if (settings?.shop) settings.shop = await withResolvedLoosterCost(settings.shop)
  return settings
}
