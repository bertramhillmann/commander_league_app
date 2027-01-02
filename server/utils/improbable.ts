import { grantUnlock } from './unlocks'

/**
 * STATISTICALLY IMPROBABLE ('zarek', utils/unlocks): a player flips a coin at a table (the `roll`
 * action with 2 sides, the table's settings) IMPROBABLE_FLIPS times in a row with the same result,
 * the first and the last of them at most IMPROBABLE_MS apart. Their flips at any table count, one
 * after another; other dice don't break it. Only while the game runs, never at the cow level
 * (`noUnlocks`). Kept in memory; handed out right away. Called from applyAction's `roll`
 * (server/utils/playTable).
 */

export const IMPROBABLE_FLIPS = 5
export const IMPROBABLE_MS = 60 * 60_000

const flips = new Map<string, Array<{ heads: boolean, at: number }>>()
let settled = false
let claiming = false

export function noteImprobableFlip(table: { stats?: { endedAt?: number }, noUnlocks?: true }, actor: { key: string, name: string }, heads: boolean, now = Date.now()) {
  if (settled || table.noUnlocks || table.stats?.endedAt !== undefined) return
  const recent = [...flips.get(actor.key) ?? [], { heads, at: now }].slice(-IMPROBABLE_FLIPS)
  flips.set(actor.key, recent)
  if (recent.length < IMPROBABLE_FLIPS || claiming) return
  if (!recent.every(flip => flip.heads === heads) || now - recent[0]!.at > IMPROBABLE_MS) return
  claiming = true
  grantUnlock('zarek', { name: actor.name, nameKey: actor.key })
    // Theirs now, or someone's already: either way nothing more to watch.
    .then(() => {
      settled = true
      flips.clear()
    })
    .catch(error => console.error('[unlocks] Could not hand out zarek', error))
    .finally(() => { claiming = false })
}
