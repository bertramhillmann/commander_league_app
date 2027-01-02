import { grantUnlock } from './unlocks'
import type { UnlockId } from '~/utils/unlocks'

/**
 * The first roll of a kind at a table, handed out right away, like TINYBONES; only while the game
 * runs, never at the cow level (`noUnlocks`). Called from applyAction's `roll` (server/utils/playTable).
 * - MANACRYPT ('manacrypt', utils/unlocks): the first coin flip (the `roll` action with 2 sides).
 * - DUNGEONS AND DRAGONS ('dnd', utils/unlocks): the first d20 (the `roll` action with 20 sides).
 */

type RollTable = { stats?: { endedAt?: number }, noUnlocks?: true }
type Actor = { key: string, name: string }

const settled = new Set<UnlockId>()

function firstRoll(id: UnlockId, table: RollTable, actor: Actor) {
  if (settled.has(id) || table.noUnlocks || table.stats?.endedAt !== undefined) return
  settled.add(id)
  grantUnlock(id, { name: actor.name, nameKey: actor.key }).catch((error) => {
    settled.delete(id)
    console.error(`[unlocks] Could not hand out ${id}`, error)
  })
}

export const noteCoinFlip = (table: RollTable, actor: Actor) => firstRoll('manacrypt', table, actor)
export const noteD20Roll = (table: RollTable, actor: Actor) => firstRoll('dnd', table, actor)
