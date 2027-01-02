import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { offerNightmare } from '../../utils/ashiok'

/** NIGHTMARE WEAVER: whether Ashiok may show in the game list now (server/utils/ashiok). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { free: await offerNightmare(await unlockPlayerOf(session)) }
})
