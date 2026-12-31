import { noteTableUnlock } from './tableUnlocks'
import type { PlayTable } from './playTable'

/**
 * NO INTERNET ('chrome'): a seated player whose connection to a running table dropped (their last
 * one there: closing one of two tabs is no disconnect) and who comes back to the same table while
 * it still runs. A reload counts. Only noted on the table (server/utils/tableUnlocks), handed out
 * when the game is recorded. Hooked in server/api/play-socket (close, admit, closeTable).
 *
 * Who dropped out is kept in memory only: after a server restart a returning player counts once
 * they drop out again.
 */

const dropped = new Map<string, Set<string>>()

const seatIn = (table: PlayTable, key: string) => table.players.find(player => player.key === key && !player.conceded)
const running = (table: PlayTable) => table.players.filter(player => !player.conceded).length >= 2 && table.stats?.endedAt === undefined

/** A seated player's last connection to the table closed. */
export function noteTableLeft(table: PlayTable, key: string) {
  if (!running(table) || !seatIn(table, key)) return
  // Kept small: a table that is long gone leaves its entry behind only until this clears.
  if (dropped.size > 500) dropped.clear()
  const keys = dropped.get(table.id) ?? new Set<string>()
  keys.add(key)
  dropped.set(table.id, keys)
}

/** A seated player was admitted to the table: back, if they had dropped out of it. */
export function noteTableRejoined(table: PlayTable, key: string) {
  const keys = dropped.get(table.id)
  if (!keys?.delete(key)) return
  if (!keys.size) dropped.delete(table.id)
  const seat = seatIn(table, key)
  if (seat && running(table)) noteTableUnlock(table, 'chrome', seat)
}

/** The table closed (recorded or deleted). */
export function forgetTableConnections(id: string) {
  dropped.delete(id)
}
