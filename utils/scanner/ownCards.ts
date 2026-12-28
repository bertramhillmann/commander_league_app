import { cardNameKey, isFreeBasicLand, isUntradableCard, type CardpoolResponse, type CardPrinting } from '~/utils/cardpool'
import { createNameIndex, type SetIndex } from './cardNames'
import type { ScannedCard } from './types'

// Scanning cards the player owns (Paper Trade Cards). The cardpool says which cards can
// turn up, so titles are matched against its few hundred names like against a chosen set
// (one good reading counts), and only the printings owned are considered. A title that
// clearly reads as another card still comes out as that card, and is left out of the trade.

export interface OwnCard {
  /** As the cardpool names it. */
  name: string
  quantity: number
  /** The printings owned; empty while the cardpool knows none. */
  printings: CardPrinting[]
}

export interface OwnCards {
  /** The cardpool's names, in the place of a chosen set's (see cardNames.matchTitle). */
  set: SetIndex
  find: (name: string) => OwnCard | undefined
}

const frontFace = (name: string) => name.split(' // ')[0]!

export function createOwnCards(cards: CardpoolResponse['cards']): OwnCards {
  const owned = cards.filter((card) => card.quantity > 0 && !isFreeBasicLand(card.name))
  const byKey = new Map<string, OwnCard>()
  const byFrontFace = new Map<string, OwnCard>()
  for (const card of owned) {
    const entry = { name: card.name, quantity: card.quantity, printings: card.printings ?? (card.printing ? [card.printing] : []) }
    byKey.set(cardNameKey(card.name), entry)
    byFrontFace.set(cardNameKey(frontFace(card.name)), entry)
  }
  const names = owned.map((card) => card.name)
  return {
    set: { code: 'cardpool', name: 'your cardpool', index: createNameIndex(names), names: new Set(names) },
    // Double-faced cards are in some cardpools by their front face only, and the catalog names both.
    find: (name) => byKey.get(cardNameKey(name)) ?? byFrontFace.get(cardNameKey(frontFace(name))),
  }
}

/** Why scanned cards cannot be handed over, by uid; cards that can are not in it. */
export function notTradable(cards: ScannedCard[], own: OwnCards): Record<string, string> {
  const reasons: Record<string, string> = {}
  const used = new Map<OwnCard, number>()
  for (const card of cards) {
    const owned = own.find(card.name)
    if (isFreeBasicLand(card.name)) reasons[card.uid] = 'Basic lands are free for everyone'
    else if (isUntradableCard(card.name)) reasons[card.uid] = 'Cannot be traded'
    else if (!owned) reasons[card.uid] = 'Not in your cardpool'
    else {
      const count = (used.get(owned) ?? 0) + 1
      used.set(owned, count)
      if (count > owned.quantity) reasons[card.uid] = `You own only ${owned.quantity}`
    }
  }
  return reasons
}
