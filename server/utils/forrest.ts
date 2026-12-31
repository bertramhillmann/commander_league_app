import { noteTableUnlock } from './tableUnlocks'

/**
 * "RUN FORREST RUN" (unlock 'forrest', utils/unlocks): the first player to take 10 turns in a
 * row at the Commander table, in one game, none longer than 30 seconds (so 5 minutes at most
 * together). Turns are measured as play time (server/utils/playTally: pauses taken out). Called
 * by tallyChanges whenever a turn ends; the run so far is kept in the table's tally (`quickTurns`),
 * so it survives a server restart. Noted on the table and handed out when the game is recorded
 * (server/utils/tableUnlocks, gameUnlocks).
 */

const TURNS = 10
const MAX_TURN_MS = 30_000

export function noteTurnEnded(
  table: Parameters<typeof noteTableUnlock>[0],
  state: { quickTurns?: Record<string, number> },
  player: { key: string, name: string } | undefined,
  ms: number,
) {
  if (!player) return
  const runs = state.quickTurns ??= {}
  runs[player.key] = ms <= MAX_TURN_MS ? (runs[player.key] ?? 0) + 1 : 0
  if (runs[player.key]! >= TURNS) noteTableUnlock(table, 'forrest', player)
}
