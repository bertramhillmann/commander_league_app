import { grantTableUnlockNow, IMMEDIATE_TABLE_UNLOCKS } from './immediateUnlocks'
import type { UnlockId } from '~/utils/unlocks'

/**
 * Unlocks earned by something that happens at the Commander table during a game (a one-shot,
 * 17 token creatures, a commander cast for 8 tax …) are only noted on the table here, as they
 * happen. They are handed out when the game is recorded (server/utils/gameUnlocks
 * awardRecordedGame): a table that is never recorded brings nothing. The notes live in the
 * table's stats, so they are saved with its checkpoints and dropped when it restarts.
 * Except IMMEDIATE_TABLE_UNLOCKS (server/utils/immediateUnlocks): handed out at once, never noted.
 */

/**
 * `ifWinner`: read off the final board when the game is recorded (server/utils/boardUnlocks
 * endBoardNotes), never saved on the table; it counts only for the game's sole winner.
 */
export type TableUnlockNote = { id: UnlockId, key: string, name: string, ifWinner?: true }

type NotedTable = { stats?: { endedAt?: number, unlocks?: TableUnlockNote[] }, noUnlocks?: true }

/** Whether this player already has this unlock noted at this table. */
export function hasTableUnlock(table: NotedTable, id: UnlockId, key: string) {
  return Boolean(table.stats?.unlocks?.some(note => note.id === id && note.key === key))
}

/** Notes that a player did what an unlock asks, while the game runs; once per player and unlock. */
export function noteTableUnlock(table: NotedTable, id: UnlockId, player: { key: string, name: string }) {
  const stats = table.stats
  // THERE IS NO COW LEVEL (server/utils/cowLevel): not a league game.
  if (table.noUnlocks) return
  if (!stats || stats.endedAt !== undefined || hasTableUnlock(table, id, player.key)) return
  if (IMMEDIATE_TABLE_UNLOCKS.has(id)) {
    grantTableUnlockNow(id, player)
    return
  }
  (stats.unlocks ??= []).push({ id, key: player.key, name: player.name })
}
