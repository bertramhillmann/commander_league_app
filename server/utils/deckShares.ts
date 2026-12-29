import mongoose from 'mongoose'
import { DeckShare, DECK_SHARE_LIFETIME_S } from '../models/DeckShare'
import { resolveCatalogCards } from './cardCatalog'
import { loadCardpoolWithDecks } from './decklists'
import { publishToPlayer } from './realtime'
import { getCardImageUrl, type ScryfallCard } from '~/services/scryfallService'
import {
  cardNameKey, deckCardQuantity, deckCommanderName, deckDisplayName, deckSkinImageUrl, resolveDeckCardGroup, type CardpoolDeck,
} from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { SharedDeck } from '~/utils/sharedDeck'

// Decks are private (server/utils/decklists publicCardpoolCards). "@deck: [Commander]" in a
// chat lets the other player look at one, a single time: the server hands it out only once.

/** The deck a player means: by the commander it is listed under, its own name, or its commander's card. */
export function findNamedDeck(decks: CardpoolDeck[], name: string): CardpoolDeck | undefined {
  const key = normalizeDeckIdentityKey(name)
  const byName = decks.find((deck) => deck.commanderNameKey === key)
    ?? decks.find((deck) => normalizeDeckIdentityKey(deckDisplayName(deck)) === key)
  if (byName) return byName
  const byCard = decks.filter((deck) => normalizeDeckIdentityKey(deckCommanderName(deck)) === key)
  return byCard.length === 1 ? byCard[0] : undefined
}

async function describeDeck(owner: string, deck: CardpoolDeck, copies: Awaited<ReturnType<typeof loadCardpoolWithDecks>>['copies']): Promise<SharedDeck> {
  const pool = new Map(copies.map((card) => [cardNameKey(card.name), card]))
  const catalog = await resolveCatalogCards(deck.cards.map(({ name }) => {
    const printing = pool.get(cardNameKey(name))?.printing
    return { name, id: printing?.id, setCode: printing?.set }
    // There is no second look: wait for cards the catalog does not have yet.
  }), true)
  const groups = new Map<string, SharedDeck['groups'][number]>(deck.groups.map((name) => [name, { name, count: 0, cards: [] }]))
  deck.cards.forEach((card, index) => {
    const data = catalog.cards[index] as ScryfallCard | null | undefined
    const group = groups.get(resolveDeckCardGroup(card, deck, data?.type_line))
    if (!group) return
    const quantity = deckCardQuantity(card)
    const image = deckSkinImageUrl(card.skin) ?? (data ? getCardImageUrl(data, 'normal') : null)
    group.cards.push({ name: card.name, quantity, ...(image ? { image } : {}) })
    group.count += quantity
  })
  return {
    owner,
    label: deckDisplayName(deck),
    commander: deckCommanderName(deck),
    groups: [...groups.values()].filter((group) => group.cards.length)
      .map((group) => ({ ...group, cards: group.cards.sort((left, right) => left.name.localeCompare(right.name)) })),
  }
}

/** The one look at a shared deck. Fails when it was had already, and for anyone it was not shared with. */
export async function openDeckShare(id: string, viewerKey: string): Promise<SharedDeck> {
  const share = mongoose.isValidObjectId(id) ? await DeckShare.findOne({ _id: id, toKey: viewerKey }).lean() : null
  if (!share || Date.now() - share.createdAt.getTime() > DECK_SHARE_LIFETIME_S * 1000) {
    throw createError({ statusCode: 404, statusMessage: 'This deck is no longer shared with you' })
  }
  const used = () => createError({ statusCode: 410, statusMessage: 'You have looked at this deck already' })
  if (share.openedAt) throw used()

  // Read before the look is used up, so that a failure here costs nothing.
  const { copies, decks } = await loadCardpoolWithDecks(share.fromKey)
  const deck = decks.find((entry) => entry.commanderNameKey === share.commanderNameKey)
  if (!deck) throw createError({ statusCode: 404, statusMessage: 'This deck does not exist any more' })
  const view = await describeDeck(share.from, deck, copies)

  // The check is part of the write: two tabs at once get one look between them.
  const claimed = await DeckShare.updateOne({ _id: share._id, openedAt: { $exists: false } }, { $set: { openedAt: new Date() } })
  if (claimed.modifiedCount !== 1) throw used()
  const event = { version: 1 as const, type: 'chat.deck-opened' as const, data: { id, from: share.fromKey, to: share.toKey } }
  publishToPlayer(share.fromKey, event)
  publishToPlayer(share.toKey, event)
  return view
}
