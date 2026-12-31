import { Player } from '../models/Player'
import { grantFirstUnlocks, type UnlockCandidate } from './unlocks'

/**
 * The starting display unlocks, both at the add that closes a player's starting set
 * (server/utils/cardSources: the display's last booster in, or a starting set without a display
 * finished by the player; only the add that sets `initialSet.finalizedAt` counts):
 * - THE GREAT ARCHIVE ('tamiyo'): the first player to finish.
 * - IT'S DONE. IT'S OVER NOW. ('frodo'): the last of the league's active (not dormant) players to
 *   finish: once they did, no active player's starting set is open any more.
 * One player gets at most one of the two at once (grantFirstUnlocks).
 */

let settled = false

/** Whether every active player's starting set is closed now. */
export async function allStartingSetsFinished() {
  return !(await Player.exists({ dormant: { $ne: true }, 'initialSet.finalizedAt': null }))
}

export function noteStartingSetFinished(player: { name: string, nameKey: string }) {
  if (settled) return
  void (async () => {
    const candidates: UnlockCandidate[] = [{ id: 'tamiyo', player }]
    if (await allStartingSetsFinished()) {
      candidates.push({ id: 'frodo', player })
      // Nobody can finish after the last one.
      settled = true
    }
    await grantFirstUnlocks(candidates)
  })().catch(error => console.error('[unlocks] Starting display unlocks failed', error))
}
