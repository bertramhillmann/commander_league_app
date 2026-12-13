import { cardCatalogDatabase } from '../../utils/cardCatalog'
import { cardNameCatalog } from '../../utils/scryfallCatalog.mjs'
import { getPlayerSession } from '../../utils/playerAuth'

// Every English card name, for the card scanner. The phone keeps a copy and matches
// what it reads against it, so recognising a card needs no request at all.
export default defineEventHandler(async (event) => {
  if (!getPlayerSession(event)) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  const catalog = await cardNameCatalog(await cardCatalogDatabase()).catch(() => null)
  if (!catalog) {
    throw createError({ statusCode: 503, statusMessage: 'The card names could not be loaded. Try again in a minute.' })
  }
  setResponseHeader(event, 'Cache-Control', 'private, max-age=3600')
  return { updatedAt: new Date(catalog.fetchedAt).toISOString(), names: catalog.names as string[] }
})
