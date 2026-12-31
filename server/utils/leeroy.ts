import { noteTableUnlock } from './tableUnlocks'

/**
 * LEEEEEROY JENKIIIINS! ('leeroy', utils/unlocks): the player who took the game's first turn
 * (`startIndex`) is at 0 life or less before round 6 (`turnNumber`, which goes up each time play
 * passes the first seat again, is 5 or less). Checked after every action (applyTableAction in
 * server/utils/playTable); noted on the table, handed out when the game is recorded.
 */

export const LEEROY_ROUNDS = 6

type LeeroyTable = Parameters<typeof noteTableUnlock>[0] & {
  startIndex: number
  turnNumber: number
  players: Array<{ key: string, name: string, life: number, conceded?: boolean }>
}

export function noteLeeroy(table: LeeroyTable) {
  if (table.turnNumber >= LEEROY_ROUNDS) return
  const starter = table.players[table.startIndex]
  if (!starter || starter.conceded || !(starter.life <= 0)) return
  noteTableUnlock(table, 'leeroy', { key: starter.key, name: starter.name })
}
