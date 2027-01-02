import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * THE KONAMI CODE ('konami'): ↑ ↑ ↓ ↓ ← → ← → B A typed on the dashboard within a minute
 * (composables/unlocks/useKonami). Only the browser sees the keys, so the server can only grant.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('konami', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
