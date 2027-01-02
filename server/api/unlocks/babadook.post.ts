import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { claimBabadook } from '../../utils/babadook'

/** WHY CAN'T YOU BE NORMAL?!: he was ignored for three minutes (server/utils/babadook). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { unlocked: await claimBabadook(await unlockPlayerOf(session)) }
})
