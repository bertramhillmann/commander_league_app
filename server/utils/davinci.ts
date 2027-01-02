import { deckMainCounts } from './playDecks'
import { grantUnlock } from './unlocks'

/**
 * THE DAVINCI CODE ('davinci', utils/unlocks): the first player whose decks in their cardpool
 * (the deck builder's decks, retired ones too) hold, between them, one deck of each size in
 * DAVINCI_COUNTS: the builder's "n / 99", the cards besides the commanders without the Maybeboard
 * (server/utils/playDecks deckMainCounts). The list is the user's, as written (4 included).
 * Checked after each deck save (PUT /api/players/<name>/decklists).
 */
export const DAVINCI_COUNTS = [1, 2, 3, 4, 5, 8, 13, 21, 34] as const

let settled = false

/** Whether these deck sizes hold every size of the code. */
export const crackedCode = (counts: readonly number[]) => DAVINCI_COUNTS.every(count => counts.includes(count))

/** After a deck was saved. Never throws. */
export function noteDecksCounted(player: () => Promise<{ name: string, nameKey: string }>, playerNameKey: string) {
  if (settled) return
  void (async () => {
    if (!crackedCode(await deckMainCounts(playerNameKey)) || settled) return
    if (await grantUnlock('davinci', await player())) settled = true
  })().catch(error => console.error('[unlocks] THE DAVINCI CODE failed', error))
}
