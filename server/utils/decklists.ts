import { Cardpool } from '../models/Cardpool'
import { Decklist } from '../models/Decklist'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import {
  buildCardDeckUsage,
  cardNameKey,
  COMMANDER_NAME_JOINER,
  DEFAULT_DECK_GROUPS,
  MAYBEBOARD_GROUP,
  deckCardQuantity,
  FREE_BASIC_LANDS,
  isBasicLand,
  isValidDeckColor,
  MAX_DECK_NAME_LENGTH,
  normalizeDeckGroups,
  splitCommanderNames,
  type CardPrinting,
  type CardpoolDeck,
  type DeckSortKey,
} from '~/utils/cardpool'
import type { ArchidektNormalizedCard } from './archidekt'
import { normalizeStoredCards } from './cardpoolCards'

export function decklistIdentity(player: { nameKey: string }, commanderName: string) {
  return {
    playerNameKey: player.nameKey,
    commanderNameKey: normalizeDeckIdentityKey(commanderName),
  }
}

export function formatDeckLink(deck: {
  playerName: string
  playerNameKey: string
  commanderName: string
  commanderNameKey: string
  archidektUrl?: string
  archidektDeckId?: string
  selectedTitle?: string
  gameChangerSlots?: string[]
  retired?: boolean
  updatedAt?: Date
}) {
  return {
    playerName: deck.playerName,
    playerNameKey: deck.playerNameKey,
    commanderName: deck.commanderName,
    commanderNameKey: deck.commanderNameKey,
    archidektUrl: deck.archidektUrl ?? '',
    archidektDeckId: deck.archidektDeckId ?? '',
    selectedTitle: deck.selectedTitle || undefined,
    gameChangerSlots: deck.gameChangerSlots ?? [],
    retired: Boolean(deck.retired),
    updatedAt: deck.updatedAt,
  }
}

export async function loadDecklistsByPlayer(playerNames: string[]) {
  const decks = await Decklist.find({ playerName: { $in: playerNames } })
    .select('playerName commanderName commanderNameKey archidektDeckId')
    .lean()
  const byPlayer = new Map<string, typeof decks>()
  for (const deck of decks) {
    const playerDecks = byPlayer.get(deck.playerName) ?? []
    playerDecks.push(deck)
    byPlayer.set(deck.playerName, playerDecks)
  }
  return byPlayer
}

// ── Decks inside the cardpool ────────────────────────────────────────────────

type StoredCardpoolDeck = {
  commanderName: string
  commanderNameKey: string
  archidektDeckId?: string
  retired?: boolean
  cards?: Array<{ name: string, group?: string, quantity?: number }>
  groups?: string[]
  sortKey?: string
  color?: string
  commander?: string
  name?: string
}

const DECK_SORT_KEYS: DeckSortKey[] = ['name', 'manaValue', 'manual']

export function normalizeDeckSortKey(value: unknown): DeckSortKey {
  return DECK_SORT_KEYS.includes(value as DeckSortKey) ? value as DeckSortKey : 'name'
}

export function formatCardpoolDeck(deck: StoredCardpoolDeck): CardpoolDeck {
  return {
    commanderName: deck.commanderName,
    commanderNameKey: deck.commanderNameKey,
    archidektDeckId: deck.archidektDeckId || undefined,
    retired: Boolean(deck.retired),
    cards: (deck.cards ?? []).map((card) => ({
      name: card.name,
      group: card.group ?? '',
      ...(isBasicLand(card.name) ? { quantity: deckCardQuantity(card) } : {}),
    })),
    groups: normalizeDeckGroups(deck.groups),
    sortKey: normalizeDeckSortKey(deck.sortKey),
    color: isValidDeckColor(deck.color) ? deck.color : undefined,
    commander: deck.commander || undefined,
    name: deck.name?.trim() || undefined,
  }
}

/** A deck name sent by a client: one line, trimmed, at most MAX_DECK_NAME_LENGTH characters. */
export function sanitizeDeckName(value: unknown) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_DECK_NAME_LENGTH)
}

export type CardpoolCopies = { name: string, quantity: number, printing?: CardPrinting, unlimited?: boolean }

/**
 * Copies per card name, with the printing of the first copy (stored cards may
 * still be plain names). The five basic lands are always there, as many as
 * needed (unlimited; quantity counts the copies actually owned).
 */
export function countCardpoolCopies(cards: unknown) {
  const copies = new Map<string, CardpoolCopies>()
  for (const card of normalizeStoredCards(cards)) {
    const key = cardNameKey(card.name)
    const entry = copies.get(key)
    if (entry) entry.quantity += 1
    else copies.set(key, { name: card.name, quantity: 1, ...(card.printing ? { printing: card.printing } : {}) })
  }
  for (const land of FREE_BASIC_LANDS) {
    const entry = copies.get(cardNameKey(land))
    if (entry) entry.unlimited = true
    else copies.set(cardNameKey(land), { name: land, quantity: 0, unlimited: true })
  }
  return copies
}

/**
 * Cleans deck cards sent by a client: only cards from the cardpool, each name
 * once, more than one copy only for basic lands, and only groups the deck
 * knows (anything else falls back to automatic).
 */
export function sanitizeDeckCards(
  cards: unknown,
  poolCopies: Map<string, { name: string }>,
  groups: string[],
) {
  const seen = new Set<string>()
  const result: Array<{ name: string, group: string, quantity: number }> = []
  for (const raw of Array.isArray(cards) ? cards : []) {
    const key = cardNameKey(String(raw?.name ?? ''))
    const poolCard = poolCopies.get(key)
    if (!poolCard || seen.has(key)) continue
    seen.add(key)
    const group = String(raw?.group ?? '').trim()
    result.push({
      name: poolCard.name,
      group: groups.includes(group) ? group : '',
      quantity: deckCardQuantity({ name: poolCard.name, quantity: Number(raw?.quantity ?? 1) }),
    })
  }
  return result
}

/**
 * The card set as commander, if it is in the cardpool; '' otherwise. Two
 * commanders ("A & B") are kept when both are in the cardpool.
 */
export function sanitizeDeckCommander(commander: unknown, poolCopies: Map<string, { name: string }>) {
  const raw = String(commander ?? '').trim()
  const whole = poolCopies.get(cardNameKey(raw))
  if (whole) return whole.name
  const parts = splitCommanderNames(raw).map((name) => poolCopies.get(cardNameKey(name))?.name)
  return parts.length === 2 && parts.every(Boolean) ? parts.join(COMMANDER_NAME_JOINER) : ''
}

/**
 * Deck cards from an Archidekt list, limited to what the cardpool holds, and
 * the card in its "Commander" category (if exactly one is there).
 */
export function deckCardsFromArchidekt(
  archidektCards: ArchidektNormalizedCard[],
  poolCopies: Map<string, { name: string }>,
) {
  const cards = sanitizeDeckCards(
    archidektCards
      .filter((card) => !card.categories.some((category) => /sideboard/i.test(category)))
      .map((card) => ({
        name: card.name,
        group: card.categories.some((category) => /maybe/i.test(category)) ? MAYBEBOARD_GROUP : '',
        quantity: card.quantity,
      })),
    poolCopies,
    DEFAULT_DECK_GROUPS,
  )
  const commanders = archidektCards.filter((card) => card.categories.some((category) => /^commander$/i.test(category)))
  const commander = commanders.length === 1 ? sanitizeDeckCommander(commanders[0]!.name, poolCopies) : ''
  return { cards, commander }
}

/** A player's cards (copies counted) and decks. */
export async function loadCardpoolWithDecks(playerNameKey: string) {
  const [pool, storedDecks] = await Promise.all([
    Cardpool.findOne({ playerNameKey }).select('cards').lean(),
    Decklist.find({ playerNameKey })
      .select('commanderName commanderNameKey archidektDeckId retired cards groups sortKey color commander name')
      .lean(),
  ])
  return {
    copies: [...countCardpoolCopies(pool?.cards).values()],
    decks: storedDecks
      .map(formatCardpoolDeck)
      .sort((left, right) => left.commanderName.localeCompare(right.commanderName)),
  }
}

/**
 * What other players see: every card, flagged when a deck plays it (inDeck) or
 * only a Maybeboard holds it (reserved). Which deck stays private, and so do
 * the decks themselves.
 */
export function publicCardpoolCards(copies: CardpoolCopies[], decks: CardpoolDeck[]) {
  const usage = buildCardDeckUsage(decks)
  return copies.map((card) => {
    const cardUsage = usage.get(cardNameKey(card.name))
    const inDeck = Boolean(cardUsage?.decks.length) && !card.unlimited
    return {
      name: card.name,
      quantity: card.quantity,
      ...(inDeck ? { inDeck: true } : {}),
      ...(!inDeck && cardUsage?.maybeboards.length && !card.unlimited ? { reserved: true } : {}),
      ...(card.unlimited ? { unlimited: true } : {}),
      ...(card.printing ? { printing: card.printing } : {}),
    }
  })
}
