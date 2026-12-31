import { noteTableUnlock } from './tableUnlocks'

/**
 * Sniper (unlock 'sniper', utils/unlocks): the first player whose commander one-shots another
 * player at the Commander table. One shot: that commander's damage on that player goes from 0
 * to 21 or more in one burst of changes, each within BURST_GAP_MS of the one before (clicking
 * +1 twenty-one times, or typing 21, both count). Called by server/utils/playTable for every
 * commander damage change; noted on the table and handed out when the game is recorded
 * (server/utils/tableUnlocks, server/utils/gameUnlocks).
 */

const BURST_GAP_MS = 5000
const LETHAL = 21

type Burst = { from: number, at: number }
// `${table}:${target}:${commander}` → the burst going on now. Kept briefly, in this process only.
const bursts = new Map<string, Burst>()

export function noteCommanderDamage(change: {
  table: { id: string } & Parameters<typeof noteTableUnlock>[0]
  /** Key of the player taking the damage. */
  target: string
  commander: string
  /** The commander's owner. */
  owner: { key: string, name: string }
  previous: number
  next: number
}, now = Date.now()) {
  if (change.owner.key === change.target) return
  const id = `${change.table.id}:${change.target}:${change.commander}`
  const running = bursts.get(id)
  const burst = running && now - running.at <= BURST_GAP_MS ? running : { from: change.previous, at: now }
  burst.at = now
  bursts.set(id, burst)
  sweep(now)
  if (burst.from !== 0 || change.next < LETHAL || change.previous >= LETHAL) return
  bursts.delete(id)
  noteTableUnlock(change.table, 'sniper', change.owner)
}

function sweep(now: number) {
  if (bursts.size < 200) return
  for (const [id, burst] of bursts) if (now - burst.at > BURST_GAP_MS) bursts.delete(id)
}
