import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/** HEARTHSTONE: the player held Space and was taken to their cardpool (components/UI/CardpoolShortcut). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('hearthstone', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
