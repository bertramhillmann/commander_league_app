import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * YOU HAVE NO POWER HERE: the player sent "@sudo" in a chat window (components/UI/ChatWindow).
 * It is no command, so it never leaves the browser as a message: only the browser sees it.
 * Calling this by hand is fair game too.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('theoden', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
