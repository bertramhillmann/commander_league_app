import {
  availableCopies,
  buildCardDeckUsage,
  cardNameKey,
  type CardpoolCardRecord,
  type TradeCard,
} from '~/utils/cardpool'

// How the cards of a completed trade move between two cardpools (see settleTrade in ./trades).

export type DeckState = {
  _id: unknown
  commanderName: string
  commander: string
  cards: Array<{ name: string, group: string, quantity: number }>
}

export interface TradeSideState {
  name: string
  cards: CardpoolCardRecord[]
  decks: DeckState[]
}

export class TradeTransferError extends Error {}

const samePrinting = (card: CardpoolCardRecord, wanted?: TradeCard['printing']) =>
  Boolean(wanted) && (wanted!.id ? card.printing?.id === wanted!.id : card.printing?.set === wanted!.set)

/**
 * Takes one copy of each card from `giver` and gives it to `receiver`. A copy a
 * deck plays cannot go (decks share one copy each); Maybeboard copies can, and
 * a card the giver no longer owns at all leaves their Maybeboards. Prefers the
 * printing the trade names, and copies not tied to a looster (a looster edit
 * would bring its copies back).
 */
function moveCards(giver: TradeSideState, receiver: TradeSideState, cards: TradeCard[]) {
  const usage = buildCardDeckUsage(giver.decks)
  const changedDecks = new Set<DeckState>()

  for (const card of cards) {
    const key = cardNameKey(card.name)
    const copies = giver.cards.filter((entry) => cardNameKey(entry.name) === key)
    if (availableCopies(copies.length, usage.get(key)) < 1) {
      throw new TradeTransferError(`${giver.name} has no free copy of ${card.name} any more`)
    }
    const pick = copies.find((entry) => samePrinting(entry, card.printing) && !entry.purchaseId)
      ?? copies.find((entry) => samePrinting(entry, card.printing))
      ?? copies.find((entry) => !entry.purchaseId)
      ?? copies[0]!
    giver.cards.splice(giver.cards.indexOf(pick), 1)

    const printing = pick.printing ?? card.printing
    receiver.cards.push({ name: pick.name, ...(printing ? { printing } : {}) })

    if (copies.length === 1) {
      for (const deck of giver.decks) {
        const kept = deck.cards.filter((entry) => cardNameKey(entry.name) !== key)
        const clearsCommander = cardNameKey(deck.commander) === key
        if (kept.length === deck.cards.length && !clearsCommander) continue
        deck.cards = kept
        if (clearsCommander) deck.commander = ''
        changedDecks.add(deck)
      }
    }
  }
  return changedDecks
}

/** Both directions of a trade on in-memory pools. Pure; throws TradeTransferError. */
export function planTradeTransfer(
  requester: TradeSideState,
  owner: TradeSideState,
  trade: { requestedCards: TradeCard[], offeredCards: TradeCard[] },
) {
  // Take first, give after: a card just received is not available to give away in the same trade.
  const incomingRequester: CardpoolCardRecord[] = []
  const incomingOwner: CardpoolCardRecord[] = []
  const ownerDecks = moveCards(owner, { ...requester, cards: incomingRequester }, trade.requestedCards)
  const requesterDecks = moveCards(requester, { ...owner, cards: incomingOwner }, trade.offeredCards)
  requester.cards.push(...incomingRequester)
  owner.cards.push(...incomingOwner)
  return { changedDecks: [...ownerDecks, ...requesterDecks] }
}
