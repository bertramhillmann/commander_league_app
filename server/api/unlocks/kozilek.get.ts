import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { offerKozilek } from '../../utils/kozilek'

/** THE GREAT DISTORTION: whether the letters may start to go (server/utils/kozilek). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { free: await offerKozilek(await unlockPlayerOf(session)) }
})
