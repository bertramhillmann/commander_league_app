import { requirePlayerSession } from '../utils/playerAuth'
import { listPlayerIcons } from '../utils/unlocks'

/** Internal name → icon (utils/unlocks), for every player who shows one instead of their portrait. */
export default defineEventHandler(async (event) => {
  requirePlayerSession(event)
  return await listPlayerIcons()
})
