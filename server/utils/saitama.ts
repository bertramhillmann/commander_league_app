import { creaturePower } from './boardUnlocks'
import { pilesOf } from './godo'
import type { LiveCard, PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'
import { fieldCardPercent } from './wanderer'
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
const isEquipment = (card: LiveCard) => {
  if (card.faceDown || !card.typeLine) return false
  const faces = card.typeLine.split(' // ')
  return /\bEquipment\b/.test((card.transformed ? faces[1] : undefined) ?? faces[0]!)
}
/** What an Equipment gives the creature it is equipped to. */
export const equipmentBonus = (card: LiveCard) => (isEquipment(card) ? Number(EQUIPPED.exec(shownText(card))?.[1] ?? 0) : 0)
/** What an area's text gives the creatures in it: power, and toughness. */
export const areaBonus = (area: Pick<TableArea, 'text'>) => Number(AREA_BONUS.exec(area.text)?.[1] ?? 0)
export const areaToughness = (area: Pick<TableArea, 'text'>) => Number(AREA_BONUS.exec(area.text)?.[2] ?? 0)

/** The areas (with a "+X/+Y") a card's middle lies in; its corner while the card size is unknown. */
export function areasAround(card: Pick<LiveCard, 'x' | 'y'>, areas: readonly TableArea[], size: { w: number, h: number } | undefined) {
  if (typeof card.x !== 'number' || typeof card.y !== 'number') return []
  const x = card.x + (size?.w ?? 0) / 2
  const y = card.y + (size?.h ?? 0) / 2
  return areas.filter(area => AREA_BONUS.test(area.text) && x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h)
}

/** The greatest power among these cards of one battlefield (positions in percent of the play area). */
export function greatestPower(cards: readonly LiveCard[], areas: readonly TableArea[], size: { w: number, h: number } | undefined, manualLands: boolean) {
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
  const inAreas = (card: LiveCard) => areasAround(card, areas, size).reduce((sum, area) => sum + areaBonus(area), 0)
  let greatest = -Infinity
  for (const [card, base] of bases) greatest = Math.max(greatest, base + (armed.get(card) ?? 0) + inAreas(card))
  return greatest
}

export function noteSaitama(table: PlayTable) {
  if (!table.stats || table.stats.endedAt !== undefined) return
  for (const seat of table.players) {
    if (seat.conceded) continue
    const own = [...table.cards.values()].filter(card => card.zone === 'battlefield' && card.controller === seat.key)
    const areas = (table.areas ?? []).filter(area => area.owner === seat.key)
    const power = greatestPower(own, areas, fieldCardPercent(table.id, seat.key), Boolean(seat.manualLands))
    if (power !== null && power >= SAITAMA_POWER) noteTableUnlock(table, 'saitama', seat)
  }
}
