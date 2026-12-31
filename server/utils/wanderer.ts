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
const sizes = new Map<string, Size>()
const sizeKey = (tableId: string, key: string) => `${tableId}\n${key}`

/** The seated player's own play area on screen, in pixels, as the table page measured it. */
export function noteFieldSize(tableId: string, key: string, field: unknown) {
  const { w, h } = (field ?? {}) as Record<string, unknown>
  if (typeof w !== 'number' || typeof h !== 'number' || !Number.isFinite(w) || !Number.isFinite(h)) return
  if (w < MIN_PX || h < MIN_PX) return
  sizes.set(sizeKey(tableId, key), { w: Math.min(MAX_PX, w), h: Math.min(MAX_PX, h) })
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
