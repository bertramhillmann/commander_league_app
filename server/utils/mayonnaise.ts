import { LIBRARY_TOP } from '~/utils/play'
import type { PlayTable } from './playTable'
import type { ActionBefore } from './playTally'
import { tallyState } from './playTally'
import { noteTableUnlock } from './tableUnlocks'

/**
 * IS MAYONNAISE AN INSTRUMENT? (unlock 'patrick', utils/unlocks): a player passes their turn
 * MAYO_PASSES times in a row having done nothing but draw, in their own turns and everyone else's:
 * no card played or moved, nothing tapped. Still allowed: drawing (the button, or the library's top
 * card dragged into the hand), untapping, passing, answering the end step without responding, their
 * own life and commander damage, mulligans and keeping, and discarding (hand to graveyard, at random
 * too: the hand-size rule). Anything else they do starts over, and the turn it happens in doesn't
 * count. Called from playTable applyTableAction after every applied action; the count is kept in the
 * table's tally (saved with checkpoints). Handed out at once (IMMEDIATE_TABLE_UNLOCKS).
 */

export const MAYO_PASSES = 3

const CALM = new Set(['draw', 'untap', 'keep', 'mulligan', 'discardRandom', 'lockLife'])

type Seat = PlayTable['players'][number]

/** Whether an applied action is nothing beyond drawing, for this player. */
function isIdle(table: PlayTable, seat: Seat, action: Record<string, unknown>, before: ActionBefore) {
  const type = action.type
  if (typeof type !== 'string') return false
  if (CALM.has(type)) return true
  if (type === 'endStep') return action.respond !== true
  if (type === 'life' || type === 'damage') return action.player === seat.key
  if (type === 'move' && action.id === LIBRARY_TOP) return action.zone === 'hand'
  if (type === 'move' || type === 'moveMany') {
    // Only discarding: every card from the hand into the graveyard.
    return before.zones.size > 0 && [...before.zones].every(([id, from]) => from === 'hand' && table.cards.get(id)?.zone === 'graveyard')
  }
  return false
}

export function noteMayonnaise(table: PlayTable, seat: Seat, payload: unknown, before: ActionBefore) {
  if (!table.stats || table.stats.endedAt !== undefined) return
  const action = (payload ?? {}) as Record<string, unknown>
  const state = tallyState(table)
  const passes = state.idlePasses ??= {}
  // -1: something done this turn; the pass that ends it brings the count back to 0.
  if (action.type !== 'pass') {
    if (!isIdle(table, seat, action, before)) passes[seat.key] = -1
    return
  }
  const count = (passes[seat.key] ?? 0) + 1
  passes[seat.key] = count
  if (count >= MAYO_PASSES && !seat.conceded) noteTableUnlock(table, 'patrick', seat)
}
