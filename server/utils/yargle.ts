import { creaturePower, creatureToughness } from './boardUnlocks'
import type { LiveCard, PlayTable } from './playTable'
import { areaBonusOf } from './saitama'
import { noteTableUnlock } from './tableUnlocks'
import { liveBattlefields } from './wanderer'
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
function hasYargle(cards: readonly LiveCard[], areas: readonly TableArea[], size: { w: number, h: number } | undefined) {
  return cards.some((card) => {
    if (card.ability) return false
    const power = creaturePower(card)
    const toughness = creatureToughness(card)
    if (power === null || toughness === null) return false
    const bonus = areaBonusOf(card, areas, size)
    return power + bonus.power === YARGLE.power && toughness + bonus.toughness === YARGLE.toughness
  })
}

export function noteYargle(table: PlayTable) {
  for (const { seat, cards, areas, size } of liveBattlefields(table)) {
    if (hasYargle(cards, areas, size)) noteTableUnlock(table, 'yargle', seat)
  }
}
