import { tallyState } from './playTally'
import type { LiveCard, PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'
import { isBasicLandCard, type PlayZone } from '~/utils/play'

/**
 * NOTHING GOES TO WASTE (unlock 'muldrotha', utils/unlocks): the first player to bring a creature, an
 * artifact, an enchantment and a land card from their own graveyard onto the battlefield in one table
 * game, four different cards (a card with two of the types, an artifact creature say, fills one of
 * them, as Muldrotha allows one of each). Brought back: moved by its owner from the graveyard straight
 * onto the battlefield, or cast by its owner from the graveyard onto the stack and from there onto the
 * battlefield (countered, or back anywhere else, it doesn't count). Types by the front face's type
 * line, as the card lies in the graveyard; a card without one by a basic land's name. Tokens never.
 * Called from moveCard (server/utils/playTable); kept in the table's tally (`graveCast`, `wasteTypes`),
 * saved with checkpoints. Handed out at once (IMMEDIATE_TABLE_UNLOCKS).
 */

export const WASTE_TYPES = ['Creature', 'Artifact', 'Enchantment', 'Land'] as const

/** The permanent types of the card's front face, as it lies in a graveyard. */
export function wasteTypesOf(card: Pick<LiveCard, 'typeLine' | 'name'>): string[] {
  if (card.typeLine) {
    const front = card.typeLine.split(' // ')[0] ?? ''
    return WASTE_TYPES.filter(type => new RegExp(`\\b${type}\\b`, 'i').test(front))
  }
  return card.name && isBasicLandCard({ name: card.name }) ? ['Land'] : []
}

/** Whether these cards (the types of each) cover all four types, a different card for each. */
export function coversWaste(cards: ReadonlyArray<readonly string[]>) {
  const fill = (at: number, used: ReadonlySet<number>): boolean => at === WASTE_TYPES.length
    || cards.some((types, index) => !used.has(index) && types.includes(WASTE_TYPES[at]!) && fill(at + 1, new Set([...used, index])))
  return fill(0, new Set())
}

export function noteGraveReturn(table: PlayTable, actor: { key: string, name: string }, card: LiveCard, from: PlayZone, zone: PlayZone) {
  if (card.token || card.ability || from === zone) return
  if (!table.stats || table.stats.endedAt !== undefined) return
  const types = wasteTypesOf(card)
  if (!types.length) return
  const state = tallyState(table)
  // Cast from the graveyard: remembered until it leaves the stack.
  if (from === 'graveyard' && zone === 'stack') {
    if (actor.key !== card.owner) return
    const cast = state.graveCast ??= []
    if (!cast.includes(card.id)) cast.push(card.id)
    return
  }
  let back = from === 'graveyard' && zone === 'battlefield' && actor.key === card.owner
  if (from === 'stack' && state.graveCast?.includes(card.id)) {
    state.graveCast = state.graveCast.filter(id => id !== card.id)
    back = zone === 'battlefield'
  }
  if (!back) return
  const owner = table.players.find(seat => seat.key === card.owner)
  if (!owner) return
  const mine = (state.wasteTypes ??= {})[owner.key] ??= {}
  mine[card.id] = types
  if (coversWaste(Object.values(mine))) noteTableUnlock(table, 'muldrotha', owner)
}
