import { Cardpool } from '../models/Cardpool'
import { Decklist } from '../models/Decklist'
import { ensurePlayerExists } from './playerData'
import { addImportedCards, pinCardpoolPrintings } from './cardpoolCards'
import type { ImportListCard } from './cardImport'
import {
  countCardpoolCopies,
  decklistIdentity,
  formatCardpoolDeck,
  sanitizeDeckCards,
  sanitizeDeckCommander,
} from './decklists'
import {
  cardNameKey,
  deckCardQuantity,
  isBasicLand,
  isFreeBasicLand,
  MAYBEBOARD_GROUP,
  normalizeDeckGroups,
} from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/** Only the signed-in player adds cards to their own cardpool. */
export function assertOwnCardpool(sessionUser: string | undefined, playerName: string) {
  if (!sessionUser) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!playerName || normalizeDeckIdentityKey(sessionUser) !== normalizeDeckIdentityKey(playerName)) {
    throw createError({ statusCode: 403, statusMessage: 'You can only import into your own cardpool' })
  }
}

/**
 * Adds a card list to a player's cardpool: cards they own fewer copies of than
 * the list names are added. With commanderName, the cards also go into that deck
 * (cards already in it stay). Maybeboard cards are not added to the cardpool; a
 * deck only takes them onto its Maybeboard when they are owned. Shared by the
 * list import and the card scanner.
 */
export async function importCardsIntoCardpool(playerName: string, cards: ImportListCard[], commanderName = '') {
  const player = await ensurePlayerExists(playerName)

  // Basic lands are in every cardpool already.
  const owned = cards.filter((card) => card.board !== 'maybe' && !isFreeBasicLand(card.name))
  const added = await addImportedCards(player.name, owned)
  await pinCardpoolPrintings(player).catch((error) => console.warn('[Cardpool] Could not pin printings', error?.message))

  let deck = null
  if (commanderName) {
    const identity = decklistIdentity(player, commanderName)
    const [existing, pool] = await Promise.all([
      Decklist.findOne(identity).select('cards groups commander').lean(),
      Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards').lean(),
    ])
    const groups = normalizeDeckGroups(existing?.groups)
    const storedCards: Array<{ name: string, group?: string, quantity?: number }> = existing?.cards ?? []
    const deckCards = storedCards.map((card) => ({ name: card.name, group: card.group ?? '', quantity: card.quantity ?? 1 }))
    for (const card of cards) {
      if (card.board === 'side') continue
      const maybe = card.board === 'maybe'
      const inDeck = deckCards.find((entry) => cardNameKey(entry.name) === cardNameKey(card.name))
      if (!inDeck) {
        deckCards.push({ name: card.name, group: maybe ? MAYBEBOARD_GROUP : '', quantity: card.quantity })
        continue
      }
      if (!maybe && inDeck.group === MAYBEBOARD_GROUP) inDeck.group = ''
      if (!maybe && isBasicLand(card.name)) {
        inDeck.quantity = deckCardQuantity({ name: card.name, quantity: Math.max(inDeck.quantity, card.quantity) })
      }
    }
    const poolCopies = countCardpoolCopies(pool?.cards ?? [])
    const commanders = cards.filter((card) => card.board === 'commander')
    const commander = existing?.commander
      || (commanders.length ? sanitizeDeckCommander(commanders.map((card) => card.name).join(' & '), poolCopies) : '')

    const saved = await Decklist.findOneAndUpdate(
      identity,
      {
        $set: { cards: sanitizeDeckCards(deckCards, poolCopies, groups), groups, commander },
        $setOnInsert: { playerName: player.name, commanderName },
      },
      { upsert: true, new: true },
    ).lean()
    deck = formatCardpoolDeck(saved!)
  }

  return { added, deck }
}
