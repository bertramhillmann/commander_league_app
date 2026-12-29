import { PrizePoolItem } from '../../../models/PrizePoolItem'
import { cardCatalogDatabase } from '../../../utils/cardCatalog'
import { requireAdminSession } from '../../../utils/playerAuth'
import { assertNoCeremony, changePrizePoolCalc, loadPrizePoolCalc } from '../../../utils/prizePoolCalc'
import { fetchPrintingsByNumber } from '../../../utils/scryfallCatalog.mjs'
import type { PrizePoolPrice } from '~/utils/prizePoolAdmin'
import { isSameCardName, parsePrizePoolProduct } from '~/utils/prizePoolProducts'

type PricedCard = { name: string, set: string, collector_number: string, prices?: { eur?: string | null, eur_foil?: string | null } }

/**
 * Fills in the single cards without a market price from Scryfall, which has Cardmarket's
 * trend prices. Prices an admin entered stay. `skipped`: the cards it has no price for, and why.
 */
export default defineEventHandler(async (event) => {
  requireAdminSession(event)
  const state = await loadPrizePoolCalc()
  assertNoCeremony(state)

  const items = await PrizePoolItem.find({}).select('description language').lean()
  const priced = new Set(state.prices.filter((entry) => entry.priceEuro !== null).map((entry) => entry.key))
  const unpriced = [...new Map(items.map((item) => parsePrizePoolProduct(item.description, item.language === 'de' ? 'de' : 'en'))
    .filter((product) => product.type === 'card' && !priced.has(product.key))
    .map((product) => [product.key, product])).values()]
  // Scryfall's euro price is no German copy's: those are priced by hand.
  const open = unpriced.filter((product) => product.language !== 'de')

  let cards: PricedCard[] = []
  if (open.length) {
    try {
      cards = await fetchPrintingsByNumber(await cardCatalogDatabase(), open)
    } catch {
      throw createError({ statusCode: 502, statusMessage: 'Scryfall cannot be reached right now. Please try again in a minute.' })
    }
  }

  const found: PrizePoolPrice[] = []
  const skipped: Array<{ name: string, reason: string }> = unpriced
    .filter((product) => product.language === 'de')
    .map((product) => ({ name: `${product.name} ${product.set} #${product.number} (German)`, reason: 'German copy: enter its price by hand' }))
  for (const product of open) {
    const card = cards.find((entry) => entry.set === product.set.toLowerCase() && entry.collector_number.toLowerCase() === product.number.toLowerCase())
    const price = Number((product.foil ? card?.prices?.eur_foil : card?.prices?.eur) ?? Number.NaN)
    const name = `${product.name} ${product.set} #${product.number}`
    if (!card) skipped.push({ name, reason: 'no such set and number' })
    else if (!isSameCardName(product.name, card.name)) skipped.push({ name, reason: `this number is ${card.name}` })
    else if (!Number.isFinite(price)) skipped.push({ name, reason: `no ${product.foil ? 'foil' : 'non-foil'} price` })
    else found.push({ key: product.key, priceEuro: price, cardmarketUrl: '', source: 'scryfall' })
  }

  const next = await changePrizePoolCalc((current) => {
    assertNoCeremony(current)
    const byKey = new Map(current.prices.map((entry) => [entry.key, entry]))
    for (const suggestion of found) {
      const known = byKey.get(suggestion.key)
      if (known && known.priceEuro !== null) continue
      byKey.set(suggestion.key, { ...suggestion, cardmarketUrl: known?.cardmarketUrl ?? '' })
    }
    return found.length ? { prices: [...byKey.values()] } : {}
  })
  return { state: next, found: found.length, skipped }
})
