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
  deckCommanderName,
  deckSlotUse,
  FREE_BASIC_LANDS,
  isBasicLand,
  isIrregularCard,
  isValidDeckColor,
  MAX_DECK_NAME_LENGTH,
  normalizeDeckCombos,
  deckCardCombos,
  normalizeDeckGroups,
  normalizeDeckSkin,
  splitCommanderNames,
  type CardPrinting,
  type ComboPartner,
  type CardpoolDeck,
  type DeckSortKey,
} from '~/utils/cardpool'
import type { ArchidektNormalizedCard } from './archidekt'
import { comboPartners, gameChangers, isBannedCard } from './cardCatalog'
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
  cards?: Array<{ name: string, group?: string, quantity?: number, combos?: number[], combo?: number, skin?: string }>
  groups?: string[]
  sortKey?: string
  color?: string
  commander?: string
  name?: string
}

/** A deck card's skin, spread into the card; nothing when it is not a printing id. */
export function skinField(value: unknown): { skin?: string } {
  const skin = normalizeDeckSkin(value)
  return skin ? { skin } : {}
}

const DECK_SORT_KEYS: DeckSortKey[] = ['name', 'manaValue', 'manual']

export function normalizeDeckSortKey(value: unknown): DeckSortKey {
  return DECK_SORT_KEYS.includes(value as DeckSortKey) ? value as DeckSortKey : 'name'
}

/** A deck card's combos as stored: `combos`, or nothing; older single `combo` numbers are read too. */
function comboField(card: { combo?: unknown, combos?: unknown }) {
  const combos = deckCardCombos({ combo: card.combo as number | undefined, combos: card.combos as number[] | undefined })
  return combos.length ? { combos } : {}
}

export function formatCardpoolDeck(deck: StoredCardpoolDeck): CardpoolDeck {
  return {
    commanderName: deck.commanderName,
    commanderNameKey: deck.commanderNameKey,
    archidektDeckId: deck.archidektDeckId || undefined,
    retired: Boolean(deck.retired),
    cards: normalizeDeckCombos((deck.cards ?? []).map((card) => ({
      name: card.name,
      group: card.group ?? '',
      ...(isBasicLand(card.name) ? { quantity: deckCardQuantity(card) } : {}),
      ...comboField(card),
      ...skinField(card.skin),
    }))),
    groups: normalizeDeckGroups(deck.groups),
    sortKey: normalizeDeckSortKey(deck.sortKey),
    color: isValidDeckColor(deck.color) ? deck.color : undefined,
    commander: deck.commander || undefined,
    name: deck.name?.trim() || undefined,
  }
}

/**
 * The cards in a deck's game changer / combo slots, one entry per slot. This
 * part of a deck is public: every player sees it on the owner's commanders.
 * Decks without cards (only linked) fall back to the slots once filled by hand.
 */
export function deckSlotCards(deck: StoredCardpoolDeck & { gameChangerSlots?: string[] }, changers: Set<string>): string[][] {
  if (!deck.cards?.length) {
    const handFilled = (deck.gameChangerSlots ?? [])
      .map((slot) => (slot ?? '').split(',').map((name) => name.trim()).filter(Boolean).slice(0, 2))
      .filter((names) => names.length > 0)
    // A game changer as commander takes a slot of its own, filled in or not.
    const commanders = splitCommanderNames(deckCommanderName(formatCardpoolDeck(deck)))
      .filter((name) => changers.has(cardNameKey(name)))
      .filter((name) => !handFilled.some((names) => names.length === 1 && cardNameKey(names[0]!) === cardNameKey(name)))
    return [...commanders.map((name) => [name]), ...handFilled]
  }
  const formatted = formatCardpoolDeck(deck)
  const names = [...formatted.cards.map((card) => card.name), ...splitCommanderNames(deckCommanderName(formatted))]
  const partners = comboPartners(names)
  const cardData = new Map(names.map(cardNameKey).map((key) => [key, { gameChanger: changers.has(key), comboPartners: partners.get(key) }]))
  return deckSlotUse(formatted, cardData).slots
}

/** A deck name sent by a client: one line, trimmed, at most MAX_DECK_NAME_LENGTH characters. */
export function sanitizeDeckName(value: unknown) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_DECK_NAME_LENGTH)
}

/**
 * irregular: copies still waiting for an admin's confirmation.
 * foil: copies the owner marked as foil (0 when none).
 * printings: every printing owned, when the copies are of several.
 */
export type CardpoolCopies = { name: string, quantity: number, foil: number, printing?: CardPrinting, printings?: CardPrinting[], unlimited?: boolean, irregular?: number, gameChanger?: boolean, banned?: boolean, comboPartners?: ComboPartner[] }

/**
 * Copies per card name, with the printing of the first copy (stored cards may
 * still be plain names). The basic lands (snow-covered too) are always there, as many as
 * needed (unlimited; quantity counts the copies actually owned).
 */
export function countCardpoolCopies(cards: unknown) {
  const copies = new Map<string, CardpoolCopies>()
  for (const card of normalizeStoredCards(cards)) {
    const key = cardNameKey(card.name)
    const entry = copies.get(key) ?? { name: card.name, quantity: 0, foil: 0, ...(card.printing ? { printing: card.printing } : {}) }
    entry.quantity += 1
    if (card.irregular) entry.irregular = (entry.irregular ?? 0) + 1
    if (card.foil) entry.foil += 1
    if (card.printing) {
      const known = entry.printings ?? (entry.printing ? [entry.printing] : [])
      const isKnown = known.some((printing) => printing.id === card.printing!.id
        && printing.set === card.printing!.set && printing.collectorNumber === card.printing!.collectorNumber)
      if (!isKnown) entry.printings = [...known, card.printing]
    }
    copies.set(key, entry)
  }
  for (const land of FREE_BASIC_LANDS) {
    const entry = copies.get(cardNameKey(land))
    if (entry) entry.unlimited = true
    else copies.set(cardNameKey(land), { name: land, quantity: 0, foil: 0, unlimited: true })
  }
  return copies
}

/**
 * Cleans deck cards sent by a client: only cards from the cardpool, each name
 * once, more than one copy only for basic lands, only groups the deck knows
 * (anything else falls back to automatic), and at most two cards per combo.
 * Cards on the season's ban list never go in, not even on the Maybeboard.
 */
export function sanitizeDeckCards(
  cards: unknown,
  poolCopies: Map<string, { name: string }>,
  groups: string[],
) {
  const seen = new Set<string>()
  const result: Array<{ name: string, group: string, quantity: number, combos?: number[], skin?: string }> = []
  for (const raw of Array.isArray(cards) ? cards : []) {
    const key = cardNameKey(String(raw?.name ?? ''))
    const poolCard = poolCopies.get(key)
    if (!poolCard || seen.has(key) || isBannedCard(poolCard.name)) continue
    seen.add(key)
    const group = String(raw?.group ?? '').trim()
    result.push({
      name: poolCard.name,
      group: groups.includes(group) ? group : '',
      quantity: deckCardQuantity({ name: poolCard.name, quantity: Number(raw?.quantity ?? 1) }),
      ...comboField(raw ?? {}),
      ...skinField(raw?.skin),
    })
  }
  return normalizeDeckCombos(result)
}

/**
 * The card set as commander, if it is in the cardpool and not banned; '' otherwise.
 * Two commanders ("A & B") are kept when both are in the cardpool and neither is banned.
 */
export function sanitizeDeckCommander(commander: unknown, poolCopies: Map<string, { name: string }>) {
  const raw = String(commander ?? '').trim()
  const whole = poolCopies.get(cardNameKey(raw))
  if (whole) return isBannedCard(whole.name) ? '' : whole.name
  const parts = splitCommanderNames(raw).map((name) => poolCopies.get(cardNameKey(name))?.name)
    .map((name) => (name && !isBannedCard(name) ? name : undefined))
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
  const [pool, storedDecks, changers] = await Promise.all([
    Cardpool.findOne({ playerNameKey }).select('cards').lean(),
    Decklist.find({ playerNameKey })
      .select('commanderName commanderNameKey archidektDeckId retired cards groups sortKey color commander name')
      .lean(),
    gameChangers(),
  ])
  const copies = [...countCardpoolCopies(pool?.cards).values()]
  const partners = comboPartners(copies.map((card) => card.name))
  return {
    copies: copies.map((card): CardpoolCopies => {
      const key = cardNameKey(card.name)
      return {
        ...card,
        ...(changers.has(key) ? { gameChanger: true } : {}),
        ...(isBannedCard(card.name) ? { banned: true } : {}),
        ...(partners.has(key) ? { comboPartners: partners.get(key) } : {}),
      }
    }),
    decks: storedDecks
      .map(formatCardpoolDeck)
      .sort((left, right) => left.commanderName.localeCompare(right.commanderName)),
  }
}

/**
 * The public cardpools of several players at once (the all-players cardpool):
 * two queries in all instead of two per player.
 */
export async function loadPublicCardpools(playerNameKeys: string[]) {
  const [pools, storedDecks, changers] = await Promise.all([
    Cardpool.find({ playerNameKey: { $in: playerNameKeys } }).select('playerNameKey cards').lean(),
    Decklist.find({ playerNameKey: { $in: playerNameKeys } })
      .select('playerNameKey commanderName commanderNameKey archidektDeckId retired cards groups sortKey color commander name')
      .lean(),
    gameChangers(),
  ])
  const poolByKey = new Map(pools.map((pool) => [pool.playerNameKey, pool]))
  const decksByKey = new Map<string, CardpoolDeck[]>()
  for (const deck of storedDecks) {
    const list = decksByKey.get(deck.playerNameKey) ?? []
    list.push(formatCardpoolDeck(deck))
    decksByKey.set(deck.playerNameKey, list)
  }
  return new Map(playerNameKeys.map((key) => [
    key,
    publicCardpoolCards(
      [...countCardpoolCopies(poolByKey.get(key)?.cards).values()]
        .map((card) => ({
          ...card,
          ...(changers.has(cardNameKey(card.name)) ? { gameChanger: true } : {}),
          ...(isBannedCard(card.name) ? { banned: true } : {}),
        })),
      decksByKey.get(key) ?? [],
    ),
  ]))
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
      ...(card.irregular ? { irregular: card.irregular } : {}),
      ...(card.foil ? { foil: card.foil } : {}),
      ...(card.printing ? { printing: card.printing } : {}),
      // Public catalog data: everyone sees which cards are game changers or banned.
      ...(card.gameChanger ? { gameChanger: true } : {}),
      ...(card.banned ? { banned: true } : {}),
      ...(card.comboPartners ? { comboPartners: card.comboPartners } : {}),
    }
  })
}

/**
 * Deck cards that may be saved: a card whose copies are all irregular only
 * stays in a deck that held it already (a deck import the player accepted it
 * for); it cannot be added anew until an admin confirms it.
 */
export function withoutNewIrregularCards<T extends { name: string }>(
  cards: T[],
  poolCopies: Map<string, CardpoolCopies>,
  previousCards: Array<{ name: string }> = [],
) {
  const before = new Set(previousCards.map((card) => cardNameKey(card.name)))
  return cards.filter((card) => {
    const key = cardNameKey(card.name)
    const copies = poolCopies.get(key)
    return !copies || !isIrregularCard(copies) || before.has(key)
  })
}
