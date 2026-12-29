import { Cardpool } from '../models/Cardpool'
import { Decklist } from '../models/Decklist'
import { ensurePlayerExists } from './playerData'
import { addSourcedCards, type SourceChoice } from './cardSources'
import type { ImportListCard } from './cardImport'
import type { AdminLogVia } from '~/utils/adminLog'
import {
  countCardpoolCopies,
  decklistIdentity,
  formatCardpoolDeck,
  sanitizeDeckCards,
  sanitizeDeckCommander,
  withoutNewIrregularCards,
} from './decklists'
import {
  cardNameKey,
  deckCardQuantity,
  isBasicLand,
  MAYBEBOARD_GROUP,
  normalizeDeckGroups,
  sourceAwaitsAdmin,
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
 * Adds a card list to a player's cardpool, every copy tagged with where it came
 * from (see addSourcedCards). With commanderName, the cards also go into that
 * deck (cards already in it stay); irregular and Event-Set cards do not, they
 * wait for an admin first. Maybeboard and sideboard cards are not added to the
 * cardpool. Shared by the list import and the card scanner.
 */
export async function importCardsIntoCardpool(
  playerName: string,
  cards: ImportListCard[],
  choice: SourceChoice,
  commanderName = '',
  via: AdminLogVia = 'import',
) {
  const owned = cards.filter((card) => card.board === 'main' || card.board === 'commander')
  const result = await addSourcedCards(playerName, owned, choice, via)
  const initial = 'initial' in result ? result.initial : undefined
  const eventSet = 'eventSet' in result ? result.eventSet : undefined
  // Copies from banned sets did not go into the cardpool, so they cannot go into the deck either.
  const banned = result.banned ?? []
  const deckCards = banned.length
    ? owned.filter((card) => !banned.some((entry) => cardNameKey(entry.name) === cardNameKey(card.name) && entry.set === card.printing?.set?.toLowerCase()))
    : owned
  const deck = commanderName && !sourceAwaitsAdmin(choice.kind)
    ? await addCardsToDeck(playerName, deckCards, commanderName)
    : null
  return { added: result.added, deck, ...(initial ? { initial } : {}), ...(eventSet ? { eventSet } : {}), ...(banned.length ? { banned } : {}) }
}

/**
 * Puts cards into one of the player's decks (cards already in it stay). Only
 * cards in the cardpool go in, and cards whose copies are all irregular only
 * if the deck held them already. The deck's commander is set from the list's
 * commander cards when it has none yet.
 */
export async function addCardsToDeck(
  playerName: string,
  cards: ImportListCard[],
  commanderName: string,
  options: {
    /** Irregular cards the player accepted for this deck (a deck import): they may go in. */
    allowIrregular?: string[]
    /** A new deck's own name (an imported deck keeps the name it had). */
    name?: string
  } = {},
) {
  const player = await ensurePlayerExists(playerName)
  const identity = decklistIdentity(player, commanderName)
  const [existing, pool] = await Promise.all([
    Decklist.findOne(identity).select('cards groups commander').lean(),
    Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards').lean(),
  ])
  const groups = normalizeDeckGroups(existing?.groups)
  const storedCards: Array<{ name: string, group?: string, quantity?: number, combos?: number[], combo?: number, skin?: string }> = existing?.cards ?? []
  const deckCards: Array<{ name: string, group: string, quantity: number, combos?: number[], combo?: number, skin?: string }> = storedCards
    .map((card) => ({ name: card.name, group: card.group ?? '', quantity: card.quantity ?? 1, combos: card.combos, combo: card.combo, skin: card.skin }))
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
      $set: {
        cards: withoutNewIrregularCards(
          sanitizeDeckCards(deckCards, poolCopies, groups),
          poolCopies,
          [...storedCards, ...(options.allowIrregular ?? []).map((name) => ({ name }))],
        ),
        groups,
        commander,
      },
      $setOnInsert: { playerName: player.name, commanderName, ...(options.name ? { name: options.name } : {}) },
    },
    { upsert: true, new: true },
  ).lean()
  return formatCardpoolDeck(saved!)
}
