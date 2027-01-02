import { creaturePower } from './boardUnlocks'
import type { LiveCard, PlayTable } from './playTable'
import { areaBonusOf } from './saitama'
import { noteTableUnlock } from './tableUnlocks'
import { liveBattlefields } from './wanderer'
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
function totalPower(cards: readonly LiveCard[], areas: readonly TableArea[], size: { w: number, h: number } | undefined) {
  let total = 0
  for (const card of cards) {
    if (card.ability) continue
    const power = creaturePower(card)
    if (power === null) continue
    total += Math.max(0, power + areaBonusOf(card, areas, size).power)
  }
  return total
}

export function noteVorinclex(table: PlayTable) {
  for (const { seat, cards, areas, size } of liveBattlefields(table)) {
    if (totalPower(cards, areas, size) >= VORINCLEX_POWER) noteTableUnlock(table, 'vorinclex', seat)
  }
}
