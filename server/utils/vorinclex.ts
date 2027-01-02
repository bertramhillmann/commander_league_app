import { creaturePower } from './boardUnlocks'
import type { LiveCard, PlayTable } from './playTable'
import { areaBonus, areasAround } from './saitama'
import { noteTableUnlock } from './tableUnlocks'
import { fieldCardPercent } from './wanderer'
import type { TableArea } from '~/utils/play'

/**
 * SURVIVAL OF THE FITTEST (unlock 'vorinclex', utils/unlocks): the creatures a player controls on the
 * battlefield have VORINCLEX_POWER (100) power or more together, while the game runs; that player gets
 * it. Each creature's power: the base (set at the table, else printed) with +1/+1 and -1/-1 counters
 * (creaturePower, server/utils/boardUnlocks), plus every area on its battlefield whose text holds
 * "+X/+Y" and in which the card's middle lies (as for YARGLE AND MUTANI, server/utils/yargle).
 * Equipment doesn't count (the user's list: counters and drawn areas). A creature whose power can't
 * be told (`*`, X) adds nothing, nor does one below 0. Checked after every table action; noted on the
 * table, handed out when the game is recorded.
 */

export const VORINCLEX_POWER = 100

/** The power of these cards of one battlefield added up (creatures only, each at least 0). */
export function totalPower(cards: readonly LiveCard[], areas: readonly TableArea[], size: { w: number, h: number } | undefined) {
  let total = 0
  for (const card of cards) {
    if (card.ability) continue
    const power = creaturePower(card)
    if (power === null) continue
    total += Math.max(0, power + areasAround(card, areas, size).reduce((sum, area) => sum + areaBonus(area), 0))
  }
  return total
}

export function noteVorinclex(table: PlayTable) {
  if (!table.stats || table.stats.endedAt !== undefined) return
  for (const seat of table.players) {
    if (seat.conceded) continue
    const own = [...table.cards.values()].filter(card => card.zone === 'battlefield' && card.controller === seat.key)
    if (!own.length) continue
    const areas = (table.areas ?? []).filter(area => area.owner === seat.key)
    if (totalPower(own, areas, fieldCardPercent(table.id, seat.key)) >= VORINCLEX_POWER) noteTableUnlock(table, 'vorinclex', seat)
  }
}
