import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { offerDeadpool } from '../../utils/deadpool'

/** THE FOURTH WALL: Deadpool's chat opened; whether he may stay (server/utils/deadpool). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { free: await offerDeadpool(await unlockPlayerOf(session)) }
})
