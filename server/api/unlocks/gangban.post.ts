import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/** GANGBANG STYLE?: the player zoomed their hand at a game table to the largest size (pages/play/table/[id]). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('gangban', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
