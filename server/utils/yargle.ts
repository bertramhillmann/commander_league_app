import { creaturePower, creatureToughness } from './boardUnlocks'
import type { LiveCard, PlayTable } from './playTable'
import { areaBonus, areasAround, areaToughness } from './saitama'
import { noteTableUnlock } from './tableUnlocks'
import { fieldCardPercent } from './wanderer'
import type { TableArea } from '~/utils/play'

/**
 * YARGLE AND MUTANI (unlock 'yargle', utils/unlocks): a creature at exactly YARGLE power and toughness
 * (19/6) on the battlefield while the game runs; its controller gets it. Power and toughness: the
 * base (set at the table, else printed: `TableCard.power` / `toughness`) with +1/+1 and -1/-1 counters
 * (creaturePower / creatureToughness, server/utils/boardUnlocks), plus every area on its battlefield
 * whose text holds "+X/+Y" and in which the card's middle lies (as for ONE PUNCH MEN, server/utils/saitama).
 * Equipment doesn't count (the user's list: base values, counters, zones). `*` or X: unknown, never
 * counts. Checked after every table action; noted on the table, handed out when the game is recorded.
 */

export const YARGLE = { power: 19, toughness: 6 }

/** Whether one of these cards of one battlefield is exactly 19/6. */
export function hasYargle(cards: readonly LiveCard[], areas: readonly TableArea[], size: { w: number, h: number } | undefined) {
  return cards.some((card) => {
    if (card.ability) return false
    const power = creaturePower(card)
    const toughness = creatureToughness(card)
    if (power === null || toughness === null) return false
    const around = areasAround(card, areas, size)
    return power + around.reduce((sum, area) => sum + areaBonus(area), 0) === YARGLE.power
      && toughness + around.reduce((sum, area) => sum + areaToughness(area), 0) === YARGLE.toughness
  })
}

export function noteYargle(table: PlayTable) {
  if (!table.stats || table.stats.endedAt !== undefined) return
  for (const seat of table.players) {
    if (seat.conceded) continue
    const own = [...table.cards.values()].filter(card => card.zone === 'battlefield' && card.controller === seat.key)
    if (!own.length) continue
    const areas = (table.areas ?? []).filter(area => area.owner === seat.key)
    if (hasYargle(own, areas, fieldCardPercent(table.id, seat.key))) noteTableUnlock(table, 'yargle', seat)
  }
}
