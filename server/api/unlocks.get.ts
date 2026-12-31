import { noStore, requirePlayerSession } from '../utils/playerAuth'
import { unlockStatusOf } from '../utils/unlocks'

/** The signed-in player's unlocks: what they own, the icon they show, and whether Tom waits for them. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return await unlockStatusOf(session.userKey)
})
