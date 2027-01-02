import { creaturePower } from './boardUnlocks'
import { isEquipment, pilesOf } from './godo'
import type { LiveCard, PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'
import { liveBattlefields } from './wanderer'
import { isLandCard, type TableArea } from '~/utils/play'

/**
 * ONE PUNCH MEN (unlock 'saitama', utils/unlocks): a creature with SAITAMA_POWER power or more on the
 * battlefield while the game runs; its controller gets it. Power:
 * - its base (set at the table, else printed) plus +1/+1 and -1/-1 counters (creaturePower, as for
 *   CRATERHOOF BEHEMOTH);
 * - plus every Equipment in its pile (cards joined by lying over one another, as for GODO) whose shown
 *   face's text says "Equipped creature gets +X/+Y" (the first such phrase; X may be negative);
 * - plus every area on its battlefield whose text holds "+X/+Y" (the first such; "-X/-Y" too) and in
 *   which the card's middle lies.
 * Piles and a card's middle need the size of a card on the controller's screen (sent with the table
 * page's ping, server/utils/wanderer); until it arrives, Equipment doesn't count and areas go by the
 * card's corner. Checked after every table action; handed out at once (IMMEDIATE_TABLE_UNLOCKS).
 */

export const SAITAMA_POWER = 40

const EQUIPPED = /equipped creature gets ([+-]\d+)\/[+-]\d+/i
const AREA_BONUS = /([+-]\d+)\/([+-]\d+)/

type FieldCard = LiveCard & { x: number, y: number }

function shownText(card: LiveCard) {
  if (card.faceDown || !card.text) return ''
  const faces = card.text.split('\n//\n')
  return (card.transformed ? faces[1] : undefined) ?? faces[0]!
}
/** What an Equipment gives the creature it is equipped to. */
const equipmentBonus = (card: LiveCard) => (isEquipment(card) ? Number(EQUIPPED.exec(shownText(card))?.[1] ?? 0) : 0)

/**
 * What the areas (with a "+X/+Y" in their text) a card's middle lies in give it, power and
 * toughness added up; its corner counts while the card size is unknown.
 */
export function areaBonusOf(card: Pick<LiveCard, 'x' | 'y'>, areas: readonly TableArea[], size: { w: number, h: number } | undefined) {
  const bonus = { power: 0, toughness: 0 }
  if (typeof card.x !== 'number' || typeof card.y !== 'number') return bonus
  const x = card.x + (size?.w ?? 0) / 2
  const y = card.y + (size?.h ?? 0) / 2
  for (const area of areas) {
    const match = AREA_BONUS.exec(area.text)
    if (!match || x < area.x || x > area.x + area.w || y < area.y || y > area.y + area.h) continue
    bonus.power += Number(match[1])
    bonus.toughness += Number(match[2])
  }
  return bonus
}

/** The greatest power among these cards of one battlefield (positions in percent of the play area). */
function greatestPower(cards: readonly LiveCard[], areas: readonly TableArea[], size: { w: number, h: number } | undefined, manualLands: boolean) {
  const bases = new Map<LiveCard, number>()
  for (const card of cards) {
    const power = card.ability ? null : creaturePower(card)
    if (power !== null) bases.set(card, power)
  }
  if (!bases.size) return null
  const field = cards.filter((card): card is FieldCard => typeof card.x === 'number' && typeof card.y === 'number' && (manualLands || !isLandCard(card)))
  const armed = new Map<LiveCard, number>()
  if (size && field.some(card => equipmentBonus(card) !== 0)) {
    for (const pile of pilesOf(field, size)) {
      for (const creature of pile) {
        if (!bases.has(creature)) continue
        armed.set(creature, pile.reduce((sum, card) => sum + (card === creature ? 0 : equipmentBonus(card)), 0))
      }
    }
  }
  let greatest = -Infinity
  for (const [card, base] of bases) greatest = Math.max(greatest, base + (armed.get(card) ?? 0) + areaBonusOf(card, areas, size).power)
  return greatest
}

export function noteSaitama(table: PlayTable) {
  for (const { seat, cards, areas, size } of liveBattlefields(table)) {
    const power = greatestPower(cards, areas, size, Boolean(seat.manualLands))
    if (power !== null && power >= SAITAMA_POWER) noteTableUnlock(table, 'saitama', seat)
  }
}
