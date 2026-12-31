import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { curseStatus } from '../../utils/samara'

/** YOU ARE DEAD: where the signed-in player is in it (server/utils/samara). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return await curseStatus(session.userKey)
})
