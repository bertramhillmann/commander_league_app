import { tallyState } from './playTally'
import type { PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'

/**
 * CHANDRA NALAAR (unlock 'chandra', utils/unlocks): the first player to play 9 red (color
 * identity) instants or sorceries in one table game. Played: the card went from its owner's hand
 * onto the stack or the battlefield, and from there (directly or later) into the graveyard. Back
 * to hand or library first, it starts over. Called from moveCard (server/utils/playTable) for
 * every card move; what is under way is kept in the table's tally (`castFromHand`, `redSpells`),
 * so it survives a server restart. Noted on the table and handed out when the game is recorded
 * (server/utils/tableUnlocks, gameUnlocks). Cards from decks loaded before color identity was
 * kept on table cards have none and do not count.
 */

export const RED_SPELLS = 9

export function isRedSpell(card: { typeLine?: string, colorIdentity?: string[], token?: boolean }) {
  return !card.token && Boolean(card.colorIdentity?.includes('R')) && /\b(Instant|Sorcery)\b/.test(card.typeLine ?? '')
}

export function noteSpellMove(
  table: PlayTable,
  card: { id: string, owner: string, typeLine?: string, colorIdentity?: string[], token?: boolean },
  from: string,
  to: string,
) {
  if (!isRedSpell(card) || !table.stats || table.stats.endedAt !== undefined) return
  const state = tallyState(table)
  if (from === 'hand' && (to === 'stack' || to === 'battlefield')) {
    const cast = state.castFromHand ??= []
    if (!cast.includes(card.id)) cast.push(card.id)
    return
  }
  const at = state.castFromHand?.indexOf(card.id) ?? -1
  if (at < 0) return
  if (to === 'hand' || to === 'library') {
    state.castFromHand!.splice(at, 1)
    return
  }
  if (to !== 'graveyard') return
  state.castFromHand!.splice(at, 1)
  const counts = state.redSpells ??= {}
  counts[card.owner] = (counts[card.owner] ?? 0) + 1
  const owner = table.players.find(player => player.key === card.owner)
  if (owner && counts[card.owner]! >= RED_SPELLS) noteTableUnlock(table, 'chandra', owner)
}
