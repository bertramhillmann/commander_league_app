import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { PrizePoolPrice } from '~/utils/prizePoolAdmin'
import type { PrizePoolProductItem } from '~/utils/prizePoolCalc'
import { itemContributions, type PrizePoolItemRecord } from '~/utils/prizePoolItems'
import { parsePrizePoolProduct, prizePoolItemLabel, type PrizePoolProduct } from '~/utils/prizePoolProducts'

const toCents = (euro: number) => Math.round(euro * 100)

/** The prize-pool items as the calculation needs them, each with its product's market price. */
export function toProductItems(items: PrizePoolItemRecord[], prices: PrizePoolPrice[]): PrizePoolProductItem[] {
  const priceByKey = new Map(prices.map((entry) => [entry.key, entry.priceEuro]))
  return items.map((item) => {
    const { key } = parsePrizePoolProduct(item.description, item.language)
    const price = priceByKey.get(key) ?? null
    return {
      id: item.id,
      key,
      label: prizePoolItemLabel(item.description, item.language),
      ...(item.language === 'de' ? { language: 'de' as const } : {}),
      contributions: itemContributions(item).map((share) => ({ player: normalizeDeckIdentityKey(share.playerName), cents: toCents(share.amountEuro) })),
      costCents: toCents(item.priceEuro),
      marketCents: price === null ? null : toCents(price),
    }
  })
}

/** All items of one product: one row of the market prices. */
export interface PrizePoolProductGroup {
  product: PrizePoolProduct
  label: string
  count: number
  costCents: number
  marketCents: number | null
}

export function groupByProduct(items: PrizePoolProductItem[]): PrizePoolProductGroup[] {
  const groups = new Map<string, PrizePoolProductGroup>()
  for (const item of items) {
    const group = groups.get(item.key)
    if (group) {
      group.count++
      group.costCents += item.costCents
    } else {
      const description = item.language === 'de' ? item.label.replace(/ \(German\)$/, '') : item.label
      const product = parsePrizePoolProduct(description, item.language)
      groups.set(item.key, { product, label: item.label, count: 1, costCents: item.costCents, marketCents: item.marketCents })
    }
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, 'de'))
}
