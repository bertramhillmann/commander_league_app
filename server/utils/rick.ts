import { noteTableUnlock } from './tableUnlocks'

/**
 * NEVER GONNA GIVE YOU UP (unlock 'rick', utils/unlocks): the first player to pay 8 commander tax
 * for one cast (cast from the command zone with 4 casts already on it, so the tax goes up to 10)
 * and see the commander arrive on the battlefield. Cast straight onto the battlefield, it counts
 * at once; cast onto the stack, it counts once it moves from there onto the battlefield (a
 * countered cast does not). Called from moveCard (server/utils/playTable) for every card move;
 * noted on the table and handed out when the game is recorded (server/utils/tableUnlocks,
 * gameUnlocks). A cast waiting on the stack is kept in memory: a server restart in between
 * forgets it.
 */

/** Casts already on the commander when it is cast: 4 means a tax of 8 for this one. */
export const RICK_CASTS_BEFORE = 4

// Commanders cast for 8 or more that are still on the stack, by table and card.
const pending = new Set<string>()

export function noteCommanderMove(move: {
  table: { id: string } & Parameters<typeof noteTableUnlock>[0]
  card: { id: string, commander?: boolean }
  from: string
  to: string
  castsBefore: number
  owner: { key: string, name: string }
}) {
  if (!move.card.commander) return
  const id = `${move.table.id}:${move.card.id}`
  let paid = false
  if (move.from === 'command' && (move.to === 'stack' || move.to === 'battlefield')) {
    pending.delete(id)
    if (move.castsBefore < RICK_CASTS_BEFORE) return
    if (move.to === 'stack') {
      if (pending.size > 500) pending.clear()
      pending.add(id)
      return
    }
    paid = true
  } else if (move.from === 'stack') {
    paid = pending.delete(id) && move.to === 'battlefield'
  }
  if (paid) noteTableUnlock(move.table, 'rick', move.owner)
}
