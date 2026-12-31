import { grantUnlock } from './unlocks'

/**
 * NORIN THE WARY ('norin', utils/unlocks): a player moves their own commander out of the command
 * zone onto the battlefield (directly, or cast via the stack) and back into the command zone from
 * the battlefield, within NORIN_MS of it leaving the command zone, both moves by them. Handed out
 * right away (the user's choice), not when the game is recorded; only while the game runs.
 * Called from moveCard (server/utils/playTable) on every zone change. In memory: a restart in
 * between forgets the first move.
 */

export const NORIN_MS = 10_000

// `${tableId}\n${cardId}` → when it left the command zone, by its owner.
const leftCommand = new Map<string, number>()
let settled = false

type Card = { id: string, owner: string, commander?: boolean, token?: boolean }

export function noteCommanderRoundTrip(
  table: { id: string, stats?: { endedAt?: number } },
  actor: { key: string, name: string },
  card: Card,
  from: string,
  to: string,
  now = Date.now(),
) {
  if (settled || !card.commander || card.token) return
  const id = `${table.id}\n${card.id}`
  // Only the owner's own moves; someone else moving it ends the try.
  if (card.owner !== actor.key || table.stats?.endedAt !== undefined) {
    leftCommand.delete(id)
    return
  }
  if (from === 'command' && (to === 'battlefield' || to === 'stack')) {
    leftCommand.set(id, now)
    return
  }
  // On its way: the stack onto the battlefield, or moved around on the battlefield.
  if (to === 'battlefield' && (from === 'stack' || from === 'battlefield')) return
  const left = leftCommand.get(id)
  leftCommand.delete(id)
  if (left === undefined || from !== 'battlefield' || to !== 'command' || now - left > NORIN_MS) return
  settled = true
  grantUnlock('norin', { name: actor.name, nameKey: actor.key }).catch((error) => {
    settled = false
    console.error('[unlocks] Could not hand out norin', error)
  })
}

export function forgetCommanderTrips(tableId: string) {
  for (const id of leftCommand.keys()) if (id.startsWith(tableId + '\n')) leftCommand.delete(id)
}
