import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { claimDeadpool } from '../../utils/deadpool'

/** THE FOURTH WALL: Deadpool unlocked himself in the terminal (server/utils/deadpool). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { unlocked: await claimDeadpool(await unlockPlayerOf(session)) }
})
