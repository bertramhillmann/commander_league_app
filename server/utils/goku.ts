import type { LiveCard, PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'
import type { PlayZone } from '~/utils/play'

/**
 * THIS ISN'T EVEN MY FINAL FORM (unlock 'goku', utils/unlocks): the first player to cast their own
 * commander (no token) from the command zone for the sixth time in one table game: moved by them from
 * the command zone onto the stack or the battlefield with GOKU_CASTS_BEFORE (5) casts already on it
 * (`TableCard.casts`, the table's tax count: raised by each such move, and by hand at the table). A
 * countered cast still counts: it was played. Called from moveCard (server/utils/playTable); noted on
 * the table, handed out when the game is recorded.
 */

export const GOKU_CASTS_BEFORE = 5

export function noteFinalForm(table: PlayTable, actor: { key: string, name: string }, card: LiveCard, from: PlayZone, zone: PlayZone, castsBefore: number) {
  if (!card.commander || card.token || from !== 'command' || (zone !== 'stack' && zone !== 'battlefield')) return
  if (actor.key !== card.owner || castsBefore < GOKU_CASTS_BEFORE) return
  noteTableUnlock(table, 'goku', actor)
}
