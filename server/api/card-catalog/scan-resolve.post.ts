import { cardCatalogDatabase, resolveCatalogCards } from '../../utils/cardCatalog'
import { findPrintings } from '../../utils/scryfallCatalog.mjs'
import { getPlayerSession } from '../../utils/playerAuth'

interface CatalogPrinting {
  id: string
  name: string
  set: string
  set_name?: string
  collector_number?: string
  image_uris?: { normal?: string }
  card_faces?: Array<{ image_uris?: { normal?: string } }>
}

const normalizeNumber = (value: string) => value.replace(/^0+(?=\d)/, '').toLowerCase()

/**
 * The printing of a scanned card. The scanner sends the name it recognised, and
 * the set code and collector number when it could read them from the card's
 * bottom line (cards since 2014 print them there). OCR misreads are expected:
 * a set or number is only used when the card really has such a printing.
 */
export default defineEventHandler(async (event) => {
  if (!getPlayerSession(event)) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  const body = await readBody<{ name?: unknown, set?: unknown, collectorNumber?: unknown }>(event)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const set = typeof body?.set === 'string' && /^[a-z0-9]{2,6}$/i.test(body.set.trim()) ? body.set.trim().toLowerCase() : ''
  const number = typeof body?.collectorNumber === 'string' && /^\d{1,4}[a-z]?$/i.test(body.collectorNumber.trim())
    ? normalizeNumber(body.collectorNumber.trim())
    : ''
  if (!name || name.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'Card name is required' })
  }

  const db = await cardCatalogDatabase()
  const printings = await findPrintings(db, name) as CatalogPrinting[]
  let card: CatalogPrinting | null = null
  let exact = false

  if (set) {
    const inSet = printings.filter((printing) => printing.set.toLowerCase() === set)
    const byNumber = number ? inSet.find((printing) => normalizeNumber(printing.collector_number ?? '') === number) : undefined
    card = byNumber ?? inSet[0] ?? null
    exact = Boolean(byNumber) || inSet.length === 1
    // Printings not known yet: ask the catalog for this set's print directly.
    if (!card && !printings.length) {
      card = (await resolveCatalogCards([{ name, setCode: set }], true)).cards[0] as CatalogPrinting | null
      exact = Boolean(card) && !number
    }
  }
  if (!card) {
    card = (await resolveCatalogCards([{ name }], true)).cards[0] as CatalogPrinting | null
    exact = false
  }
  if (!card) {
    throw createError({ statusCode: 404, statusMessage: `${name} was not found` })
  }

  return {
    name: card.name,
    printing: { id: card.id, set: card.set, ...(card.collector_number ? { collectorNumber: card.collector_number } : {}) },
    setName: card.set_name ?? card.set.toUpperCase(),
    imageUrl: card.image_uris?.normal ?? card.card_faces?.[0]?.image_uris?.normal ?? null,
    /** False when the printing is only the default guess (the set could not be read). */
    exact,
    printingCount: printings.length,
  }
})
