import { noStore, requireAdminSession } from '../../utils/playerAuth'
import { loadPrizePoolCalc } from '../../utils/prizePoolCalc'

/** Rules, player settings, market prices and the prize-giving. The items come from /api/prize-pool-items. */
export default defineEventHandler(async (event) => {
  requireAdminSession(event)
  noStore(event)
  return await loadPrizePoolCalc()
})
