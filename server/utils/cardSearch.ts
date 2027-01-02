import type { UnlockId } from '~/utils/unlocks'

/**
 * A text search in a cardpool (composables/unlocks/useCardSearchUnlocks, posted to
 * server/api/unlocks/cardsearch.post.ts): the unlocks it brings, in registry order.
 * - LAVA AXE ('lava'): "lava axe" searched in the player's own cardpool.
 * - THE IDIOT SANDWICH ('idiot'): "toast" or "bread" searched in any cardpool (a player's or /cardpool).
 * Any case; words as words ("breadth" is no bread).
 */
export function searchUnlocks(query: string, own: boolean): UnlockId[] {
  const text = query.trim().toLowerCase().replace(/\s+/g, ' ')
  return [
    ...(own && /\blava axe\b/.test(text) ? ['lava' as const] : []),
    ...(/\b(toast|bread)\b/.test(text) ? ['idiot' as const] : []),
  ]
}
