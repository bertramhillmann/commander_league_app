import { cardCatalogDatabase } from '../../utils/cardCatalog'

export default defineEventHandler(async () => {
  const db = await cardCatalogDatabase()
  return await db.collection('scryfallsets').find({}, { projection: { _id: 0 } }).toArray()
})
