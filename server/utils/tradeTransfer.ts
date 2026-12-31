import {
  buildCardDeckUsage,
  cardNameKey,
  isUntradableCard,
  type CardpoolCardRecord,
  type ImpactDeck,
  type TradeCard,
} from '~/utils/cardpool'

// How the cards of a completed trade move between two cardpools (see settleTrade in ./trades).

export type DeckState = {
  _id: unknown
  commanderName: string
  commander: string
  /** The player's own name for the deck ('' = called after its commander). */
  name?: string
  cards: Array<{ name: string, group: string, quantity: number, combos?: number[], skin?: string }>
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
 * The giver's cards that leave their decks with this trade: cards whose last
 * copy goes, and the decks (or Maybeboards) holding them. Decks share one copy,
 * so a card the giver keeps a copy of stays in its decks.
 */
export function deckRemovalImpact(giver: Pick<TradeSideState, 'cards' | 'decks'>, cards: TradeCard[]) {
  const usage = buildCardDeckUsage(giver.decks.map((deck) => ({ commanderName: deck.commanderName, cards: deck.cards })))
  const given = new Map<string, number>()
  for (const card of cards) given.set(cardNameKey(card.name), (given.get(cardNameKey(card.name)) ?? 0) + 1)

  const byName = new Map(giver.decks.map((deck) => [deck.commanderName, deck]))
  const describe = (deckName: string): ImpactDeck => {
    const deck = byName.get(deckName)
    return {
      deck: deckName,
      label: deck?.name?.trim() || deckName,
      commander: deck?.commander?.trim() || deckName,
    }
  }
  const impact: Array<{ name: string, decks: string[], deckInfo: ImpactDeck[] }> = []
  for (const card of cards) {
    const key = cardNameKey(card.name)
    if (impact.some((entry) => cardNameKey(entry.name) === key)) continue
    const owned = giver.cards.filter((entry) => cardNameKey(entry.name) === key).length
    const cardUsage = usage.get(key)
    const commanderOf = giver.decks.filter((deck) => cardNameKey(deck.commander) === key).map((deck) => deck.commanderName)
    const decks = [...new Set([...(cardUsage?.decks ?? []), ...(cardUsage?.maybeboards ?? []), ...commanderOf])]
    if (owned - (given.get(key) ?? 0) <= 0 && decks.length) impact.push({ name: card.name, decks, deckInfo: decks.map(describe) })
  }
  return impact
}

/**
 * Takes one copy of each card from `giver` and gives it to `receiver`. When the
 * last copy goes, the card leaves every deck and Maybeboard of the giver (the
 * player agreed to that when confirming). Prefers the printing the trade names,
 * and copies not tied to a looster (a looster edit would bring its copies back).
 */
function moveCards(giver: TradeSideState, receiver: TradeSideState, cards: TradeCard[]) {
  const changedDecks = new Set<DeckState>()

  for (const card of cards) {
    // Also for trades that took the card in before it became untradable.
    if (isUntradableCard(card.name)) {
      throw new TradeTransferError(`${card.name} cannot be traded: remove it from the trade`)
    }
    const key = cardNameKey(card.name)
    const copies = giver.cards.filter((entry) => cardNameKey(entry.name) === key)
    if (copies.length < 1) {
      throw new TradeTransferError(`${giver.name} does not own ${card.name} any more`)
    }
    // Confirmed copies go first; an irregular copy stays irregular with its new owner.
    // Copies of the foil kind the trade names come first (all of them when none match).
    const sameFoil = copies.filter((entry) => Boolean(entry.foil) === Boolean(card.foil))
    const candidates = sameFoil.length ? sameFoil : copies
    const ordered = [...candidates.filter((entry) => !entry.irregular), ...candidates.filter((entry) => entry.irregular)]
    const pick = ordered.find((entry) => samePrinting(entry, card.printing) && !entry.purchaseId)
      ?? ordered.find((entry) => samePrinting(entry, card.printing))
      ?? ordered.find((entry) => !entry.purchaseId)
      ?? ordered[0]!
    giver.cards.splice(giver.cards.indexOf(pick), 1)

    const printing = pick.printing ?? card.printing
    receiver.cards.push({
      name: pick.name,
      ...(printing ? { printing } : {}),
      ...(pick.irregular ? { source: 'irregular' as const, irregular: true } : {}),
      ...(pick.foil ? { foil: true, ...(pick.foilAt ? { foilAt: pick.foilAt } : {}) } : {}),
    })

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

/**
 * Cards handed over in person, one way, on in-memory pools. `moved` names the copies
 * that went, in the printing the cardpool had them. Pure; throws TradeTransferError.
 */
export function planPaperTransfer(giver: TradeSideState, receiver: TradeSideState, cards: TradeCard[]) {
  const before = receiver.cards.length
  const changedDecks = [...moveCards(giver, receiver, cards)]
  const moved: TradeCard[] = receiver.cards.slice(before)
    .map(({ name, printing, foil }) => ({ name, ...(printing ? { printing } : {}), ...(foil ? { foil: true } : {}) }))
  return { changedDecks, moved }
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
