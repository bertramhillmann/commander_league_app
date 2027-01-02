import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { claimKozilek } from '../../utils/kozilek'

/** THE GREAT DISTORTION: "kozilek" was typed into the black box (server/utils/kozilek). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { unlocked: await claimKozilek(await unlockPlayerOf(session)) }
})
