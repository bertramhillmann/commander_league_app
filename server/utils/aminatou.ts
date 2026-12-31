import { tallyState } from './playTally'
import type { PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'

/**
 * THE FATE SHIFTER (unlock 'aminatou', utils/unlocks): the first player to have had 21 different
 * cards of theirs in their scry zone over one table game (scry and surveil, the `look` action, or a
 * card moved there by hand; the same card twice counts once). Called from playTable's `look` case
 * and from moveCard; the cards seen are kept in the table's tally (`scried`), so they survive a
 * server restart. Noted on the table and handed out when the game is recorded
 * (server/utils/tableUnlocks, gameUnlocks).
 */

export const SCRIED = 21

export function noteScried(table: PlayTable, player: { key: string, name: string }, cardIds: readonly string[]) {
  if (!cardIds.length || !table.stats || table.stats.endedAt !== undefined) return
  const scried = tallyState(table).scried ??= {}
  const seen = scried[player.key] ??= []
  if (seen.length >= SCRIED) return
  for (const id of cardIds) if (!seen.includes(id)) seen.push(id)
  if (seen.length >= SCRIED) noteTableUnlock(table, 'aminatou', player)
}
