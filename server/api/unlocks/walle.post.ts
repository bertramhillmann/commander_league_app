import { Cardpool } from '../../models/Cardpool'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * DIRECTIVE? ('walle'): filters on the player's own cardpool (components/players/CardpoolPanel)
 * that leave no card at all. Only the browser sees its filters; the server checks there was a
 * cardpool to filter.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  await connectToDatabase()
  if (!await Cardpool.exists({ playerNameKey: session.userKey, 'cards.0': { $exists: true } })) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('walle', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
