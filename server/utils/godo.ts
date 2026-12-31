import { isCreature, type BoardCard } from './boardUnlocks'
import type { PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'
import { fieldCardPercent } from './wanderer'
import { isLandCard } from '~/utils/play'

/**
 * GODO, BANDIT WARLORD (unlock 'godo', utils/unlocks): the first player with a pile on their own
 * battlefield holding a creature card (no token, face up) and at least three Equipment (the face
 * they show; tokens count), all controlled by them. Checked after every table action
 * (applyTableAction, server/utils/playTable) and handed out at once (IMMEDIATE_TABLE_UNLOCKS).
 *
 * A pile is what the table page picks up when you hold a card (selectStack, pages/play/table/[id]):
 * cards joined to each other by lying over at least 40% of one another; lands in the automatic
 * row never belong to one. Positions are percentages of the play area, so a card's size there
 * comes from the player's own screen, sent with the table page's ping (server/utils/wanderer):
 * until it arrives, their piles are not checked.
 */

export const GODO_EQUIPMENT = 3
const STACK_OVERLAP = 0.4

type PileCard = BoardCard & { id: string, x?: number, y?: number }

function shownTypeLine(card: PileCard) {
  if (card.faceDown || !card.typeLine) return ''
  const faces = card.typeLine.split(' // ')
  return (card.transformed ? faces[1] : undefined) ?? faces[0]!
}
const isEquipment = (card: PileCard) => /\bEquipment\b/.test(shownTypeLine(card))
const isCreatureCard = (card: PileCard) => !card.token && !card.faceDown && Boolean(card.typeLine) && isCreature(card)

/** The piles among these cards (positions and size in percent of the play area): groups joined by overlaps. */
export function pilesOf<T extends { x: number, y: number }>(cards: readonly T[], size: { w: number, h: number }) {
  const overlaps = (a: T, b: T) =>
    Math.max(0, size.w - Math.abs(a.x - b.x)) * Math.max(0, size.h - Math.abs(a.y - b.y)) >= size.w * size.h * STACK_OVERLAP
  const rest = [...cards]
  const piles: T[][] = []
  while (rest.length) {
    const pile = [rest.pop()!]
    for (let index = 0; index < pile.length; index++) {
      for (let at = rest.length - 1; at >= 0; at--) {
        if (overlaps(pile[index]!, rest[at]!)) pile.push(...rest.splice(at, 1))
      }
    }
    piles.push(pile)
  }
  return piles
}

/** Whether one of this player's piles is armed like Godo: a creature card and three Equipment. */
export function hasGodoPile(cards: readonly PileCard[], size: { w: number, h: number }, manualLands: boolean) {
  const field = cards.filter((card): card is PileCard & { x: number, y: number } =>
    typeof card.x === 'number' && typeof card.y === 'number' && (manualLands || !isLandCard(card)))
  // Most boards hold no such thing: no need to look for piles.
  if (!field.some(isCreatureCard) || field.filter(isEquipment).length < GODO_EQUIPMENT) return false
  // Three Equipment besides the creature: an Equipment creature does not arm itself.
  return pilesOf(field, size).some(pile => pile.some(creature => isCreatureCard(creature)
    && pile.filter(card => card !== creature && isEquipment(card)).length >= GODO_EQUIPMENT))
}

export function noteGodo(table: PlayTable) {
  if (!table.stats || table.stats.endedAt !== undefined) return
  for (const seat of table.players) {
    if (seat.conceded) continue
    const size = fieldCardPercent(table.id, seat.key)
    if (!size) continue
    const own = [...table.cards.values()].filter(card => card.zone === 'battlefield' && card.controller === seat.key)
    if (hasGodoPile(own, size, Boolean(seat.manualLands))) noteTableUnlock(table, 'godo', seat)
  }
}
