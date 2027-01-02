import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { claimNightmare } from '../../utils/ashiok'

/** NIGHTMARE WEAVER: the game showing Ashiok was clicked and the mist has passed (server/utils/ashiok). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { unlocked: await claimNightmare(await unlockPlayerOf(session)) }
})
