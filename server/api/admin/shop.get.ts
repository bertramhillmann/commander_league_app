import { Settings } from '../../models/Settings'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requireAdminSession } from '../../utils/playerAuth'
import { storedShopCards } from '../../utils/shopCards'
import { countLeaguePlayers } from '../../utils/loosterCost'
import { getResolvedLeagueSettings } from '~/utils/leagueSettings'
import type { AdminShopSettings } from '~/utils/shopOptions'

/** The shop's settings with the whole card list, later seasons included. Admins only. */
export default defineEventHandler(async (event): Promise<AdminShopSettings> => {
  noStore(event)
  requireAdminSession(event)

  await connectToDatabase()
  const [settingsDoc, playerCount] = await Promise.all([
    Settings.findOne({ key: 'league' }).select('shop shopCards').lean(),
    countLeaguePlayers(),
  ])
  return {
    shop: getResolvedLeagueSettings({ shop: settingsDoc?.shop }).shop,
    cards: storedShopCards(settingsDoc),
    playerCount,
  }
})
