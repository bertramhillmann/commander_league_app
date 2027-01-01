import { Unlock } from '../models/Unlock'
import { isInLeagueScope, loadLeagueGameScope } from './leagueGames'
import type { PlayTable } from './playTable'
import { ensureUnlockDocument, grantUnlock } from './unlocks'

/**
 * SON OF ECTHELION ('denethor', utils/unlocks): the player who throws the league's 50th tomato
 * (the aimed quick emote `tomato`), counting every seated player's, over all running tables.
 * Counted like WHO THREW DAT POOP ON MAY?! (server/utils/joff), from the play socket's relayEmote
 * once the emote went out; not at the cow level, only in the league's time (`isInLeagueScope`).
 * The count is kept in the unlock's own `state.tomatoes`, so it survives a restart; it stops once
 * the unlock is owned. Granted at once to the thrower of the 50th.
 */

export const DENETHOR_TOMATOES = 50

let settled = false
// Counted one after another, so the 50th is the 50th.
let queue: Promise<void> = Promise.resolve()

export function countTomato(table: PlayTable, seat: { key: string, name: string }, now = Date.now()) {
  if (settled || table.noUnlocks || !table.stats || table.stats.endedAt !== undefined) return
  queue = queue.then(() => count(seat, now)).catch((error) => {
    console.error('[unlocks] Tomato could not be counted', error)
  })
}

async function count(seat: { key: string, name: string }, now: number) {
  if (settled || !isInLeagueScope(now, await loadLeagueGameScope())) return
  await ensureUnlockDocument('denethor')
  // Never upsert here: once owned, an upsert would make a second, unowned document.
  const doc = await Unlock.findOneAndUpdate(
    { key: 'denethor', ownerKey: null },
    { $inc: { 'state.tomatoes': 1 } },
    { new: true },
  ).lean<{ state?: { tomatoes?: number } }>()
  if (!doc) {
    settled = true
    return
  }
  if ((doc.state?.tomatoes ?? 0) < DENETHOR_TOMATOES) return
  await grantUnlock('denethor', { name: seat.name, nameKey: seat.key })
  settled = true
}
