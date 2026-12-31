import { loadRecentEarnedLoosterPoints, loosterPointBalance } from '../../utils/loosterBalance'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

/** The balance range, in L-Points, both ends included. */
const BROKE_MIN = 1
const BROKE_MAX = 10

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * INSUFFICIENT FUNDS ('cat'): the player opened the shop (pages/shop posts once per visit)
 * while their L-Point balance, worked out here like GET /api/l-points, is between 1 and 10.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const balance = await loosterPointBalance(session.userKey, await loadRecentEarnedLoosterPoints())
  if (!(balance >= BROKE_MIN - 1e-6 && balance <= BROKE_MAX + 1e-6)) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('cat', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
