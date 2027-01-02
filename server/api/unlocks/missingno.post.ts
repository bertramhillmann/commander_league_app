import { Cardpool } from '../../models/Cardpool'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'
import { distinctPoolNames } from '../../utils/urza'
import { cardNameKey } from '~/utils/cardpool'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false
/** CORRUPTED DATA: different cards (by name) in all cardpools together. */
export const MISSINGNO_CARDS = 600

/**
 * CORRUPTED DATA ('missingno'): /cardpool (every player's cards) scrolled down to the bottom and
 * then back up to the top, with no filter and no player picked (pages/cardpool). The server counts
 * the league's different cards itself (every cardpool, by name, any printing).
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  await connectToDatabase()
  const pools = await Cardpool.find({}).select('cards').lean()
  const names = new Set(pools.flatMap(pool => distinctPoolNames(pool.cards).map(cardNameKey)))
  if (names.size < MISSINGNO_CARDS) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('missingno', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
