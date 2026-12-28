import { cardCatalogDatabase } from '../../utils/cardCatalog'
import { setCardList } from '../../utils/scryfallCatalog.mjs'
import { getPlayerSession } from '../../utils/playerAuth'

/**
 * The names of every card in a set, for the card scanner: when the player says which
 * set the cards come from, titles are matched against the set's names first, and a
 * card's printing in that set is known without comparing pictures.
 */
export default defineEventHandler(async (event) => {
  if (!getPlayerSession(event)) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  const { set } = getQuery(event)
  if (typeof set !== 'string' || !/^[a-z0-9]{2,6}$/i.test(set.trim())) {
    throw createError({ statusCode: 400, statusMessage: 'A set code is required' })
  }
  const list = await setCardList(await cardCatalogDatabase(), set.trim()).catch(() => null)
  if (!list) {
    throw createError({ statusCode: 503, statusMessage: 'The set could not be loaded. Try again in a minute.' })
  }
  setResponseHeader(event, 'Cache-Control', 'private, max-age=3600')
  return list as { code: string, name: string, names: string[] }
})
