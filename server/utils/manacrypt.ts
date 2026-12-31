import { grantUnlock } from './unlocks'

/**
 * MANACRYPT ('manacrypt', utils/unlocks): the first player to flip a coin at a table (the `roll`
 * action with 2 sides). Handed out right away, like TINYBONES, only while the game runs, never at
 * the cow level (`noUnlocks`). Called from applyAction's `roll` (server/utils/playTable).
 */

let settled = false

export function noteCoinFlip(table: { stats?: { endedAt?: number }, noUnlocks?: true }, actor: { key: string, name: string }) {
  if (settled || table.noUnlocks || table.stats?.endedAt !== undefined) return
  settled = true
  grantUnlock('manacrypt', { name: actor.name, nameKey: actor.key }).catch((error) => {
    settled = false
    console.error('[unlocks] Could not hand out manacrypt', error)
  })
}
