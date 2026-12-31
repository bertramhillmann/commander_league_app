import { gameChangers } from './cardCatalog'
import { grantUnlock } from './unlocks'
import { cardNameKey } from '~/utils/cardpool'

/**
 * ARE WE THE BADDIES? ('hans', utils/unlocks): the first player to put a game changer (the
 * season's list, server/utils/cardCatalog gameChangers) into one of their decks in the deck
 * builder: a save (PUT /api/players/<name>/decklists) holding one that the deck did not hold
 * before. The commander slot does not count, nor do decks linked from Archidekt.
 */

type Player = { name: string, nameKey: string }
type DeckCard = { name: string }

let settled = false

/** The game changers in `after` that `before` did not hold. */
export function addedGameChangers(before: readonly DeckCard[], after: readonly DeckCard[], changers: ReadonlySet<string>) {
  const had = new Set(before.map(card => cardNameKey(card.name)))
  return after.filter(card => !had.has(cardNameKey(card.name)) && changers.has(cardNameKey(card.name))).map(card => card.name)
}

/** After a deck was saved; `player` is looked up only when it qualifies. Never throws. */
export function noteDeckSaved(player: () => Promise<Player>, before: readonly DeckCard[], after: readonly DeckCard[]) {
  if (settled) return
  void (async () => {
    if (!addedGameChangers(before, after, await gameChangers()).length || settled) return
    settled = true
    try {
      await grantUnlock('hans', await player())
    } catch (error) {
      settled = false
      throw error
    }
  })().catch(error => console.error('[unlocks] ARE WE THE BADDIES? failed', error))
}
