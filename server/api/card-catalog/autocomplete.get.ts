import { cardCatalogDatabase } from '../../utils/cardCatalog'
import { autocompleteCardNames } from '../../utils/scryfallCatalog.mjs'

// Card names for a partly typed name (fixing a misspelt cardpool card).
export default defineEventHandler(async (event) => {
  const { q } = getQuery(event)
  const query = typeof q === 'string' ? q.trim() : ''
  if (query.length < 2 || query.length > 100) return { names: [] }
  const names = await autocompleteCardNames(await cardCatalogDatabase(), query).catch(() => [])
  return { names }
})
