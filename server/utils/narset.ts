import { tallyState } from './playTally'
import type { LiveCard, PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'
import type { PlayZone } from '~/utils/play'

/**
 * NARSET, ENLIGHTENED MASTER (unlock 'narset', utils/unlocks): the first player to put NARSET_SPELLS
 * different instant or sorcery cards onto the stack in one table game (any face of the type line;
 * no tokens, so no spell copies; the same card again counts once), moved there by them from any
 * other zone. Called from moveCard (server/utils/playTable); the cards are kept in the table's tally
 * (`stackSpells`), saved with checkpoints. Handed out at once (IMMEDIATE_TABLE_UNLOCKS).
 */

export const NARSET_SPELLS = 15

export const isInstantOrSorcery = (typeLine?: string) => Boolean(typeLine) && /\b(Instant|Sorcery)\b/i.test(typeLine!)

export function noteStackSpell(table: PlayTable, actor: { key: string, name: string }, card: LiveCard, from: PlayZone, zone: PlayZone) {
  if (zone !== 'stack' || from === 'stack' || card.token || card.ability || !isInstantOrSorcery(card.typeLine)) return
  if (!table.stats || table.stats.endedAt !== undefined) return
  const spells = tallyState(table).stackSpells ??= {}
  const cast = spells[actor.key] ??= []
  if (cast.length >= NARSET_SPELLS || cast.includes(card.id)) return
  cast.push(card.id)
  if (cast.length >= NARSET_SPELLS) noteTableUnlock(table, 'narset', actor)
}
