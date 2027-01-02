import type { PlayTable } from './playTable'
import type { TallyState } from './playTally'
import { noteTableUnlock } from './tableUnlocks'

/**
 * TRAININGS DUMMY (unlock 'dummy', utils/unlocks): at a four-player table a player passes their turn,
 * each of the three others attacks them (the table's attack action, in that attacker's own turn) and
 * nobody else, and then it is their turn again. The turns between theirs must be exactly the three
 * others' (an extra turn is no turn end at the table, so it counts as part of that player's turn). Read off the recent turns kept by server/utils/napoleon
 * (`TallyState.peace.turns`, saved with checkpoints) when a turn begins, from playTally tallyChanges.
 * Handed out at once (IMMEDIATE_TABLE_UNLOCKS).
 */

export function noteDummy(table: PlayTable, state: TallyState, current: string) {
  if (table.players.length !== 4) return
  const turns = state.peace?.turns ?? []
  if (turns.length < 4) return
  const [own, ...others] = turns.slice(-4)
  if (own!.key !== current) return
  const attackers = new Set(others.map(turn => turn.key))
  if (attackers.size !== 3 || attackers.has(current)) return
  if (!others.every(turn => turn.targets.length === 1 && turn.targets[0] === current)) return
  const seat = table.players.find(player => player.key === current)
  if (seat && !seat.conceded) noteTableUnlock(table, 'dummy', seat)
}
