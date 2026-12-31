import { noteTableUnlock } from './tableUnlocks'
import type { PlayTable } from './playTable'

/**
 * WHERE IS EVERYBODY? ('travolta'): a seated player still at their running table when every other
 * seated player's connection to it has dropped (conceded players still connected keep them
 * company; spectators do not). Checked when a connection to the table closes, so the first
 * player to open a new table is not alone before the others arrive. Only noted on the table
 * (server/utils/tableUnlocks), handed out when the game is recorded. Hooked in
 * server/api/play-socket (close).
 */

/** After a connection to the table closed: `online` = the seated players still connected. */
export function noteAloneAtTable(table: PlayTable, online: ReadonlySet<string>) {
  if (online.size !== 1 || table.stats?.endedAt !== undefined) return
  if (table.players.filter(player => !player.conceded).length < 2) return
  const [key] = online
  const seat = table.players.find(player => player.key === key && !player.conceded)
  if (seat) noteTableUnlock(table, 'travolta', seat)
}
