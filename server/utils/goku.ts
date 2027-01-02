import { tallyState } from './playTally'
import type { LiveCard, PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'
import type { PlayZone } from '~/utils/play'

/**
 * THIS ISN'T EVEN MY FINAL FORM (unlock 'goku', utils/unlocks): the first player whose commander
 * (the card, no token) arrives on the battlefield for the sixth time in one table game, from any zone
 * (command zone, stack, graveyard, exile, hand, library …; moved within the battlefield doesn't count,
 * a cast that never lands neither). Counted per card id, whoever moved it; goes to the commander's
 * owner. Called from moveCard (server/utils/playTable); kept in the table's tally (`commanderArrivals`),
 * so it survives a server restart; noted on the table, handed out when the game is recorded.
 */

export const GOKU_ARRIVALS = 6

export function noteFinalForm(table: PlayTable, owner: { key: string, name: string }, card: LiveCard, from: PlayZone, zone: PlayZone) {
  if (!card.commander || card.token || zone !== 'battlefield' || from === 'battlefield') return
  if (!table.stats || table.stats.endedAt !== undefined) return
  const arrivals = tallyState(table).commanderArrivals ??= {}
  arrivals[card.id] = (arrivals[card.id] ?? 0) + 1
  if (arrivals[card.id]! >= GOKU_ARRIVALS) noteTableUnlock(table, 'goku', owner)
}
