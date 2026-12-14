import { requirePlayerSession } from '../utils/playerAuth'
import { listDisplayNames } from '../utils/playerAccounts'

/** Internal name → display name, for players that chose one. */
export default defineEventHandler(async (event) => {
  requirePlayerSession(event)
  return await listDisplayNames()
})
