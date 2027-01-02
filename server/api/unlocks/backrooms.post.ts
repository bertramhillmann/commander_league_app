import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

/**
 * THE BACKROOMS (composables/unlocks/useBackrooms): five page changes within a second took the player to
 * level 0. Only the browser sees its own navigation, so the server can only hand it out.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { unlocked: await grantUnlock('backrooms', await unlockPlayerOf(session)) }
})
