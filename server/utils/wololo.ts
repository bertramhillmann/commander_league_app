import type { PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'

/**
 * WOLOLO (unlock 'wololo', utils/unlocks): a player takes commander damage (the counter goes up)
 * from their own commander while another player controls that commander on their battlefield;
 * that other player gets it. Called by server/utils/playTable for every commander damage change,
 * next to "Et tu, Brute?" (server/utils/brute). The commander card is found by its owner and name
 * (a table commander is no card id). Noted on the table and handed out when the game is recorded.
 */
export function noteConvertedCommander(table: PlayTable, change: {
  /** Key of the player taking the damage. */
  target: string
  /** Key of the commander's owner. */
  owner: string
  /** The commander's name. */
  name: string
  previous: number
  next: number
}) {
  if (change.owner !== change.target || change.next <= change.previous) return
  const card = [...table.cards.values()].find(entry => entry.commander && !entry.token && entry.owner === change.owner
    && entry.name === change.name && entry.zone === 'battlefield' && entry.controller !== change.owner)
  const convert = card && table.players.find(player => player.key === card.controller && !player.conceded)
  if (convert) noteTableUnlock(table, 'wololo', convert)
}
