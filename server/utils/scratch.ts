import type { PlayTable } from './playTable'
import type { TableUnlockNote } from './tableUnlocks'

/**
 * TIS BUT A SCRATCH ('draw', utils/unlocks): the seated player who pressed "Finish game" (the
 * finish vote's `by`) for a table game recorded as a draw: two or more players placed 1st.
 * Read off the table when it is recorded (server/utils/runningGameStates), handed out then.
 * An admin finishing a table without a seat gets nothing.
 */
export function finishNotes(table: Pick<PlayTable, 'finishVote' | 'players'>): TableUnlockNote[] {
  const vote = table.finishVote
  const seat = vote && table.players.find(player => player.key === vote.by)
  if (!vote || !seat) return []
  const firsts = vote.placements.filter(placement => placement.placement === 1).length
  return firsts >= 2 ? [{ id: 'draw', key: seat.key, name: seat.name }] : []
}
