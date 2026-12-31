import { grantUnlock } from './unlocks'

/**
 * Mr. Krabs (unlock 'krabs', utils/unlocks): the first player to hold 3000 unspent L-Points
 * (their balance: earned minus spent plus traded, server/utils/loosterBalance). Checked for the
 * signed-in player whenever their balance is looked up (server/api/l-points: on every page
 * change and after trade and Looster missives).
 */

const HOARD = 3000

// Once a grant was tried (granted, or someone owns it already), nothing more to watch.
let settled = false

/** One player's balance, just worked out. */
export function noteLPointBalance(player: { name: string, nameKey: string }, balance: number) {
  if (settled || balance < HOARD) return
  settled = true
  void grantUnlock('krabs', player).catch((error) => {
    settled = false
    console.error('[unlocks] Krabs could not be granted', error)
  })
}
