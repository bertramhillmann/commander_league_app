import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/** PERFECTLY BALANCED: the player set a cardpool's card size slider to its exact middle (components/players/CardpoolPanel). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('thanos', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
