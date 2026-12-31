import { connectToDatabase } from '../../utils/mongoose'
import { Settings } from '../../models/Settings'
import { getPlayerSession } from '../../utils/playerAuth'
import { getShopCards, storedShopCards } from '../../utils/shopCards'
import { getStartedSeasonCount, type ShopCards } from '~/utils/shopOptions'
import { withMimic } from '../../utils/mimic'

/** The shop's single cards by season: the ones on sale, and those later seasons bring. */
export default defineEventHandler(async (event): Promise<ShopCards> => {
  if (!getPlayerSession(event)) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  await connectToDatabase()
  const settingsDoc = await Settings.findOne({ key: 'league' }).lean()
  const started = getStartedSeasonCount(settingsDoc)
  // YOU SHOULD'VE CHECKED FOR TRAPS (server/utils/mimic).
  return await withMimic(getShopCards(storedShopCards(settingsDoc), started), started)
})
