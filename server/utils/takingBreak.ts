import type { PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'

/**
 * TAKING A BREAK ('break', utils/unlocks): the first player AWAY for 7 minutes straight while
 * seated (not conceded) at a running table: their table tab stays connected but hidden, and no
 * tab of the app is visible anywhere. The table page sends `visible` with its ping (every 10 s,
 * about once a minute while hidden) and pings at once when it is shown or hidden again
 * (pages/play/table/[id]). A sign of them being back (a visible table tab, the app shown
 * elsewhere: play-socket) starts over; so does a gap in the hidden pings longer than
 * GAP_MS (the tab was closed, or they went offline). A hidden tab's connection may drop and come
 * back meanwhile: that does not start over. Handed out at once (IMMEDIATE_TABLE_UNLOCKS). In memory.
 */

export const BREAK_MS = 7 * 60_000
const GAP_MS = 150_000

const away = new Map<string, { since: number, lastAt: number }>()
const awayKey = (tableId: string, key: string) => `${tableId}\n${key}`

/** A seated player's table tab reported itself hidden; `elsewhere`: some other tab of theirs is visible. */
export function noteTableHidden(table: PlayTable, key: string, elsewhere: boolean, now = Date.now()) {
  const id = awayKey(table.id, key)
  const seat = table.players.find(player => player.key === key)
  if (elsewhere || !seat || seat.conceded) {
    away.delete(id)
    return
  }
  const entry = away.get(id)
  if (!entry || now - entry.lastAt > GAP_MS) {
    away.set(id, { since: now, lastAt: now })
    return
  }
  entry.lastAt = now
  if (now - entry.since >= BREAK_MS) noteTableUnlock(table, 'break', seat)
}

/** The player shows up somewhere: every break of theirs is over. */
export function noteBackFromBreak(key: string) {
  for (const id of away.keys()) if (id.endsWith(`\n${key}`)) away.delete(id)
}

export function forgetBreaks(tableId: string) {
  for (const id of away.keys()) if (id.startsWith(`${tableId}\n`)) away.delete(id)
}
