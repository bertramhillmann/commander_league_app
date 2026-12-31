import { noteTableUnlock } from './tableUnlocks'

/**
 * "Et tu, Brute?" (unlock 'brute', utils/unlocks): the first player to take 21 commander
 * damage from their own commander at the Commander table (someone stole it, or they hit
 * themselves). Called by server/utils/playTable for every commander damage change; noted on
 * the table and handed out when the game is recorded (server/utils/tableUnlocks, gameUnlocks).
 */

const LETHAL = 21

export function noteOwnCommanderDamage(change: {
  table: Parameters<typeof noteTableUnlock>[0]
  /** The player taking the damage. */
  target: { key: string, name: string }
  /** Key of the commander's owner. */
  owner: string
  previous: number
  next: number
}) {
  if (change.owner !== change.target.key || change.previous >= LETHAL || change.next < LETHAL) return
  noteTableUnlock(change.table, 'brute', change.target)
}
