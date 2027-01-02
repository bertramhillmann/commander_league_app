import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * HACKERMAN: the app saw the player press the keys that open the browser's developer tools
 * (composables/unlocks/useHackerman). Only the browser can see that. Calling this by hand is fair game too.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('hackerman', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
