import { cardCatalogDatabase } from '../../utils/cardCatalog'
import { findPrintings } from '../../utils/scryfallCatalog.mjs'

export default defineEventHandler(async event => {
  const { name } = getQuery(event)
  if (typeof name !== 'string' || !name.trim() || name.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'Card name is required' })
  }
  return await findPrintings(await cardCatalogDatabase(), name)
})
