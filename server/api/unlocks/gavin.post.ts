import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/** IS THIS A MAGIC CARD?: the card scanner looked at one card for 7 s and could not read it (utils/scanner/unreadCard). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('gavin', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
