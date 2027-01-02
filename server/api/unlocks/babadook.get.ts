import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { offerBabadook } from '../../utils/babadook'

/** WHY CAN'T YOU BE NORMAL?!: whether he may knock (server/utils/babadook). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { free: await offerBabadook(await unlockPlayerOf(session)) }
})
