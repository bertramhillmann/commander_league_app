import type { PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'

/**
 * WHO THREW DAT POOP ON MAY?! (unlock 'joff', utils/unlocks): the first player to throw a tomato
 * (the aimed quick emote `tomato`) at another player at a running table. Spectators cannot throw
 * one. Called from the play socket's relayEmote once the emote went out (not when the emote budget
 * held it back); handed out at once (IMMEDIATE_TABLE_UNLOCKS), never at the cow level.
 */
export function noteTomatoThrown(table: PlayTable, by: string, emote: string) {
  if (emote !== 'tomato') return
  const seat = table.players.find(player => player.key === by)
  if (seat && !seat.conceded) noteTableUnlock(table, 'joff', seat)
}
