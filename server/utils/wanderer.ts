import { tallyFieldDrag } from './playTally'
import type { PlayTable } from './playTable'

/**
 * THE DARK WANDERER (unlock 'wanderer', utils/unlocks): a player dragged cards across their own
 * battlefield for WANDERER_PIXELS in total, over the league's recorded table games (game rule
 * in server/utils/gameUnlocks, from the per-game `fieldDragPx` tally).
 *
 * Positions on the table are percentages of the play area, so the pixels are the player's own:
 * the table page sends the size of its own play area on screen (zoom included) with every ping
 * (pages/play/table/[id]), kept here in memory. Until one arrives (a fresh connection, a
 * restarted server) drags are not counted.
 */

const MIN_PX = 100
const MAX_PX = 8000

type Size = { w: number, h: number }
// The play area, and a card on it (GODO, BANDIT WARLORD: server/utils/godo), in pixels.
const sizes = new Map<string, Size & { card?: Size }>()
const sizeKey = (tableId: string, key: string) => `${tableId}\n${key}`

function pixels(value: unknown, min: number): Size | undefined {
  const { w, h } = (value ?? {}) as Record<string, unknown>
  if (typeof w !== 'number' || typeof h !== 'number' || !Number.isFinite(w) || !Number.isFinite(h)) return undefined
  if (w < min || h < min) return undefined
  return { w: Math.min(MAX_PX, w), h: Math.min(MAX_PX, h) }
}

/** The seated player's own play area on screen, and a card on it, in pixels, as the table page measured them. */
export function noteFieldSize(tableId: string, key: string, field: unknown, card?: unknown) {
  const area = pixels(field, MIN_PX)
  if (!area) return
  const cardSize = pixels(card, 10)
  sizes.set(sizeKey(tableId, key), { ...area, ...(cardSize && cardSize.w < area.w && cardSize.h < area.h ? { card: cardSize } : {}) })
}

/** A card's size on this player's own play area, in percent of it like card positions; unknown until their page sent it. */
export function fieldCardPercent(tableId: string, key: string): Size | undefined {
  const size = sizes.get(sizeKey(tableId, key))
  return size?.card ? { w: size.card.w / size.w * 100, h: size.card.h / size.h * 100 } : undefined
}

/**
 * While the game runs: every seat still in it, with the cards they control on the battlefield,
 * the areas on their battlefield and a card's size there (fieldCardPercent). For the board
 * checks after each action (server/utils/godo, saitama, yargle, vorinclex).
 */
export function* liveBattlefields(table: PlayTable) {
  if (!table.stats || table.stats.endedAt !== undefined) return
  for (const seat of table.players) {
    if (seat.conceded) continue
    yield {
      seat,
      cards: [...table.cards.values()].filter(card => card.zone === 'battlefield' && card.controller === seat.key),
      areas: (table.areas ?? []).filter(area => area.owner === seat.key),
      size: fieldCardPercent(table.id, seat.key),
    }
  }
}

export function forgetFieldSizes(tableId: string) {
  for (const key of sizes.keys()) if (key.startsWith(tableId + '\n')) sizes.delete(key)
}

/** How far a move between two spots (percent of the play area) went on this player's screen. */
export function fieldDistance(size: Size | undefined, from: { x?: number, y?: number }, to: { x?: number, y?: number }) {
  if (!size || from.x === undefined || from.y === undefined || to.x === undefined || to.y === undefined) return 0
  return Math.hypot((to.x - from.x) / 100 * size.w, (to.y - from.y) / 100 * size.h)
}

/**
 * After moveCard: a card that stayed on the battlefield, on the actor's own (before and after),
 * moved by the actor. `before` is where it lay.
 */
export function noteFieldDrag(
  table: PlayTable,
  actor: { key: string },
  card: { zone: string, controller: string, x?: number, y?: number },
  before: { from: string, controller: string, x?: number, y?: number },
) {
  if (before.from !== 'battlefield' || card.zone !== 'battlefield') return
  if (before.controller !== actor.key || card.controller !== actor.key) return
  const px = fieldDistance(sizes.get(sizeKey(table.id, actor.key)), before, card)
  if (px >= 1) tallyFieldDrag(table, actor.key, Math.round(px))
}
