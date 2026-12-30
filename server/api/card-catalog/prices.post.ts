import { getPlayerSession } from '../../utils/playerAuth'
import { cardPricesInCents, type PricedCard } from '../../utils/cardPrices'

const MAX_CARDS = 500

/**
 * Market prices in cents of the cards sent ({ name, printing?, foil? }), in their order:
 * Cardmarket's trend price as Scryfall has it (the foil price for `foil: true`), null where
 * it has none (see cardPricesInCents). The answer is positional, so the same printing can be
 * sent twice, foil and not, and the two prices told apart by index.
 */
export default defineEventHandler(async (event) => {
  if (!getPlayerSession(event)) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  const body = await readBody<{ cards?: unknown }>(event)
  if (!Array.isArray(body?.cards) || body.cards.length > MAX_CARDS) {
    throw createError({ statusCode: 400, statusMessage: `cards must be a list of at most ${MAX_CARDS} cards` })
  }
  const cards: PricedCard[] = body.cards.map((raw: any) => {
    const name = typeof raw?.name === 'string' ? raw.name.trim().slice(0, 200) : ''
    const set = typeof raw?.printing?.set === 'string' ? raw.printing.set.trim().toLowerCase().slice(0, 10) : ''
    const id = typeof raw?.printing?.id === 'string' ? raw.printing.id.trim().toLowerCase().slice(0, 64) : ''
    return { name, ...(set ? { printing: { set, ...(id ? { id } : {}) } } : {}), ...(raw?.foil === true ? { foil: true } : {}) }
  })
  const known = cards.filter((card) => card.name)
  const prices = await cardPricesInCents(known)
  let next = 0
  return { prices: cards.map((card) => (card.name ? prices[next++] ?? null : null)) }
})
