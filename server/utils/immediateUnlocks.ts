import { Unlock } from '../models/Unlock'
import { grantFirstUnlocks, type UnlockCandidate } from './unlocks'
import type { UnlockId } from '~/utils/unlocks'

/**
 * Table unlocks handed out the moment they happen, not when the game is recorded (the user's
 * choice): noteTableUnlock (server/utils/tableUnlocks) sends them here instead of noting them on
 * the table. What one action brings is granted together, so of several for one player only the
 * first in the list is theirs (grantFirstUnlocks); the others can come with a later action.
 * Only while the game runs, as for every table note.
 */
export const IMMEDIATE_TABLE_UNLOCKS: ReadonlySet<UnlockId> = new Set<UnlockId>([
  'spongebob', 'rick', 'shrek', 'keanu', 'rick_2', 'jace', 'liliana', 'chandra', 'nissa', 'emrakul',
  'edgar', 'sorin', 'karn', 'aminatou', 'krenko', 'sidisi', 'gisa', 'ygra', 'sparkles', 'pony', 'jeff',
  'fullmoon', 'gitrog', 'taty', 'thassa', 'darkritual', 'skullclamp', 'kitten', 'godo', 'crater', 'joff', 'break', 'patrick', 'dummy', 'saitama', 'kiora', 'narset', 'shelob', 'serra', 'muldrotha', 'anakin', 'opposition',
])

// Owned, or being handed out right now: nothing to do. In memory, so the board, read after every
// action, costs no database call for an unlock that is gone.
const done = new Set<UnlockId>()
let batch: UnlockCandidate[] = []

export function grantTableUnlockNow(id: UnlockId, player: { key: string, name: string }) {
  if (done.has(id) || batch.some(entry => entry.id === id && entry.player.nameKey === player.key)) return
  // Everything one action notes arrives before the microtask runs.
  if (!batch.length) queueMicrotask(() => { void flush() })
  batch.push({ id, player: { name: player.name, nameKey: player.key } })
}

async function flush() {
  const candidates = batch
  batch = []
  const ids = [...new Set(candidates.map(entry => entry.id))]
  for (const id of ids) done.add(id)
  try {
    await grantFirstUnlocks(candidates)
    // Left for another time (another of the player's came first): may be tried again.
    const owned = new Set<string>(await Unlock.distinct('key', { key: { $in: ids }, ownerKey: { $ne: null } }))
    for (const id of ids) if (!owned.has(id)) done.delete(id)
  } catch (error) {
    for (const id of ids) done.delete(id)
    console.error('[unlocks] Table unlocks could not be handed out', error)
  }
}
