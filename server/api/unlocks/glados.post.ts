import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/** THERE IS NO CAKE: the player clicked the cake in the top menu (composables/unlocks/useCake). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('glados', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
