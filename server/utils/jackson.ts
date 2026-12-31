import type { TableUnlockNote } from './tableUnlocks'

/**
 * I'M JUST HERE FOR THE DRAMA ('jackson'): someone who watched a table game (a spectator, not
 * seated at it) for at least 90% of it: the time from the table's start to the game's end
 * (server/utils/playTable finalPlayStats), not the play time, which pauses while nobody acts.
 * Their connections to the table as a spectator are kept in memory (server/api/play-socket admit
 * and close; several tabs count once), and when the game is recorded
 * (server/utils/runningGameStates) they become notes for gameUnlocks, like every table note.
 * After a server restart only the watching since then counts.
 */

export const DRAMA_SHARE = 0.9

type Watcher = { name: string, open: number, since: number, spans: Array<[number, number]> }
const tables = new Map<string, Map<string, Watcher>>()

/** A spectator's connection to the table opened. */
export function noteSpectatorJoined(tableId: string, key: string, name: string, now = Date.now()) {
  // Kept small: a table that is long gone leaves its entry behind only until this clears.
  if (tables.size > 500) tables.clear()
  const watchers = tables.get(tableId) ?? new Map<string, Watcher>()
  tables.set(tableId, watchers)
  const watcher = watchers.get(key) ?? { name, open: 0, since: now, spans: [] }
  if (!watcher.open) watcher.since = now
  watcher.open++
  watchers.set(key, watcher)
}

/** A spectator's connection to the table closed. */
export function noteSpectatorLeft(tableId: string, key: string, now = Date.now()) {
  const watcher = tables.get(tableId)?.get(key)
  if (!watcher?.open) return
  watcher.open--
  if (!watcher.open) watcher.spans.push([watcher.since, now])
}

/** The table closed (recorded or deleted). */
export function forgetSpectators(tableId: string) {
  tables.delete(tableId)
}

type WatchedTable = { id: string, startedAt: number, players: ReadonlyArray<{ key: string }>, stats?: { endedAt?: number, lastActionAt?: number } }

/** When the game is recorded: everyone not seated who watched any of it (DEATH IS AN ART, server/utils/gameUnlocks). */
export function tableSpectators(table: WatchedTable, now = Date.now()): Array<{ key: string, name: string }> {
  const watchers = tables.get(table.id)
  if (!watchers) return []
  const start = table.startedAt
  const end = Math.max(start, table.stats?.endedAt ?? table.stats?.lastActionAt ?? now)
  const seated = new Set(table.players.map(player => player.key))
  return [...watchers].filter(([key, watcher]) => {
    if (seated.has(key)) return false
    const spans = watcher.open ? [...watcher.spans, [watcher.since, now] as [number, number]] : watcher.spans
    return spans.some(([from, to]) => Math.min(to, end) > Math.max(from, start))
  }).map(([key, watcher]) => ({ key, name: watcher.name }))
}

/** When the game is recorded: everyone not seated who watched 90% of it. */
export function spectatorNotes(table: WatchedTable, now = Date.now()): TableUnlockNote[] {
  const watchers = tables.get(table.id)
  if (!watchers) return []
  const start = table.startedAt
  const end = Math.max(start, table.stats?.endedAt ?? table.stats?.lastActionAt ?? now)
  if (end <= start) return []
  const seated = new Set(table.players.map(player => player.key))
  const notes: TableUnlockNote[] = []
  for (const [key, watcher] of watchers) {
    if (seated.has(key)) continue
    const spans = watcher.open ? [...watcher.spans, [watcher.since, now] as [number, number]] : watcher.spans
    // Within the game only (a restart starts it anew); spans of one watcher never overlap.
    const watched = spans.reduce((sum, [from, to]) => sum + Math.max(0, Math.min(to, end) - Math.max(from, start)), 0)
    if (watched >= DRAMA_SHARE * (end - start)) notes.push({ id: 'jackson', key, name: watcher.name })
  }
  return notes
}
