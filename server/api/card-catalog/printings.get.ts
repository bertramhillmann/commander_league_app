import { cardCatalogDatabase } from '../../utils/cardCatalog'
import { printingFeatures } from '../../utils/printingFeatures'
import { findPrintings } from '../../utils/scryfallCatalog.mjs'

/**
 * Every printing of a card, newest first. With features=1 (the card scanner) each
 * printing also carries the tiny grid of its picture, base64, for matching the
 * camera's picture against it (see server/utils/printingFeatures.ts).
 */
export default defineEventHandler(async event => {
  const { name, features } = getQuery(event)
  if (typeof name !== 'string' || !name.trim() || name.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'Card name is required' })
  }
  const db = await cardCatalogDatabase()
  const printings = await findPrintings(db, name)
  if (features !== '1') return printings
  const grids = await printingFeatures(db, printings)
  return printings.map((card: { id: string }) => {
    const feature = grids.get(card.id)
    return feature ? { ...card, feature } : card
  })
})
