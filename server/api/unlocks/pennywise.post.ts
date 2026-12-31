import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { balloonFloats } from '../../utils/pennywise'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/** WE ALL FLOAT DOWN HERE: the balloon at the end of the game list was clicked (server/utils/pennywise). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  if (!(await balloonFloats())) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('pennywise', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
