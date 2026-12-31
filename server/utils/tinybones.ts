import { grantUnlock } from './unlocks'

/**
 * TINYBONES, DISCARD PARTY ('tinybones', utils/unlocks): a player used the table's "Discard whole
 * hand" button (the client's moveMany carries `discardHand`), the cards went to the graveyard and
 * the hand is empty. Handed out right away (the user's choice), not when the game is recorded;
 * only while the game runs. Called from applyAction's moveMany (server/utils/playTable).
 */

let settled = false

export function noteDiscardedHand(table: { stats?: { endedAt?: number } }, actor: { key: string, name: string }) {
  if (settled || table.stats?.endedAt !== undefined) return
  settled = true
  grantUnlock('tinybones', { name: actor.name, nameKey: actor.key }).catch((error) => {
    settled = false
    console.error('[unlocks] Could not hand out tinybones', error)
  })
}
