import { cardCatalogDatabase } from '../../utils/cardCatalog'

export default defineEventHandler(async () => {
  const db = await cardCatalogDatabase()
  // Card name lists and cover art are cached on the sets too: not part of the set catalog.
  return await db.collection('scryfallsets')
    .find({}, { projection: { _id: 0, cardNames: 0, cardNamesAt: 0, coverArt: 0, coverArtAt: 0 } })
    .toArray()
})
