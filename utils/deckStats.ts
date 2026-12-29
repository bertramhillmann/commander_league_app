// What the deck stats popup shows: the mana curve, card types, colours and land odds of a
// deck, and random opening hands. Everything counts the library: the cards you draw from,
// so without the commanders and the Maybeboard.

import {
  CARD_TYPE_GROUPS,
  cardNameKey,
  deckCardQuantity,
  isLandEntry,
  manaCostSymbols,
  MAYBEBOARD_GROUP,
  resolveDeckCardGroup,
  typeGroupForCard,
  type CardpoolColor,
  type CardpoolDeck,
  type CardpoolEntry,
} from '~/utils/cardpool'

export const OPENING_HAND_SIZE = 7
/** The last column of the mana curve is "7 or more". */
export const CURVE_MAX = 7
/** An opening hand with this many lands is usually worth keeping. */
export const KEEPABLE_LANDS = { min: 2, max: 5 } as const

const COLORS: CardpoolColor[] = ['W', 'U', 'B', 'R', 'G']
const BASIC_TYPES: Record<string, CardpoolColor> = { plains: 'W', island: 'U', swamp: 'B', mountain: 'R', forest: 'G' }

type StatsDeck = Pick<CardpoolDeck, 'commanderName' | 'commander' | 'groups' | 'cards'>

export interface LibraryCard {
  name: string
  quantity: number
  /** Undefined for a card that is no longer in the cardpool. */
  entry?: CardpoolEntry
  land: boolean
}

export interface DeckStatsBar {
  label: string
  count: number
  /** The cards behind the bar, "Forest ×12" for several copies. */
  cards: string[]
}

export interface DeckStatsColor {
  color: CardpoolColor
  /** Mana symbols of this colour in the costs of the library's cards. */
  symbols: number
  /** Its part of all coloured mana symbols, 0 to 1. */
  symbolShare: number
  /** Lands that can make (or fetch) this colour. */
  lands: number
  landShare: number
}

export interface DeckStats {
  size: number
  lands: number
  /** Average mana value of the cards that are not lands; null without any. */
  averageManaValue: number | null
  curve: DeckStatsBar[]
  types: DeckStatsBar[]
  colors: DeckStatsColor[]
  /** Chance of 0, 1, 2 … lands in the opening hand, 0 to 1. */
  landOdds: number[]
  /** Copies whose card data is not there (yet): missing from the curve and types. */
  unknown: number
  /** Copies whose mana cost is not on file (cards with two faces): missing from the colours. */
  withoutCost: number
}

/** The cards the deck draws from, and the colours of its commanders. */
export function deckLibrary(deck: StatsDeck, entries: Map<string, CardpoolEntry>) {
  const cards: LibraryCard[] = []
  const identity = new Set<CardpoolColor>()
  for (const card of deck.cards) {
    const entry = entries.get(cardNameKey(card.name))
    const group = resolveDeckCardGroup(card, deck, entry?.typeLine)
    if (group === MAYBEBOARD_GROUP) continue
    if (group === 'Commander') {
      for (const color of entry?.colorIdentity ?? []) identity.add(color)
      continue
    }
    cards.push({
      name: card.name,
      quantity: deckCardQuantity(card),
      entry,
      land: isLandEntry({ name: card.name, typeLine: entry?.typeLine }),
    })
  }
  return { cards, identity }
}

/** The colours a land can make or fetch; "any colour" means those of the deck. */
export function landColors(entry: Pick<CardpoolEntry, 'name' | 'typeLine' | 'oracleText' | 'colorIdentity'>, deckColors: Iterable<CardpoolColor>) {
  const found = new Set<CardpoolColor>()
  const addTypes = (text: string) => {
    for (const [type, color] of Object.entries(BASIC_TYPES)) {
      if (new RegExp(`\\b${type}\\b`, 'i').test(text)) found.add(color)
    }
  }
  // Basic lands by name too: they count before their data has loaded.
  addTypes((entry.typeLine ?? entry.name).split('//')[0] ?? '')

  const text = entry.oracleText
  // Lands with two faces have no rules text on file: their colour identity is what they make.
  if (!text) {
    for (const color of entry.colorIdentity ?? []) found.add(color)
    return found
  }
  let any = false
  for (const [, made = ''] of text.matchAll(/\badd\b([^.\n]*)/gi)) {
    for (const [, symbol = ''] of made.matchAll(/\{([^}]+)\}/g)) {
      for (const color of COLORS) if (symbol.toUpperCase().split('/').includes(color)) found.add(color)
    }
    if (/\bany (?:one )?(?:color|type)\b|\bchosen color\b|\bcolor identity\b|\bcombination of colors\b/i.test(made)) any = true
  }
  for (const [, wanted = ''] of text.matchAll(/\bsearch your library for ([^.\n]*?\bcards?\b)/gi)) {
    addTypes(wanted)
    if (/\bbasic land\b/i.test(wanted)) any = true
  }
  if (any) for (const color of deckColors) found.add(color)
  return found
}

/** Chance of exactly 0, 1, 2 … lands among `drawn` cards off a shuffled library. */
export function landCountOdds(size: number, lands: number, drawn = OPENING_HAND_SIZE) {
  const hand = Math.min(drawn, size)
  // Card by card: the chance of having k lands so far, then the next card is a land or not.
  let odds = [1]
  for (let taken = 0; taken < hand; taken++) {
    const next = Array.from({ length: odds.length + 1 }, () => 0)
    odds.forEach((chance, have) => {
      const land = Math.max(0, lands - have) / (size - taken)
      next[have + 1]! += chance * land
      next[have]! += chance * (1 - land)
    })
    odds = next
  }
  return odds
}

export function buildDeckStats(deck: StatsDeck, entries: Map<string, CardpoolEntry>): DeckStats {
  const { cards, identity } = deckLibrary(deck, entries)
  const bar = (label: string): DeckStatsBar => ({ label, count: 0, cards: [] })
  const fill = (target: DeckStatsBar, card: LibraryCard) => {
    target.count += card.quantity
    target.cards.push(card.quantity > 1 ? `${card.name} ×${card.quantity}` : card.name)
  }

  const curve = Array.from({ length: CURVE_MAX + 1 }, (_, value) => bar(value === CURVE_MAX ? `${value}+` : String(value)))
  const types = new Map(CARD_TYPE_GROUPS.filter((group) => group !== 'Commander').map((group) => [group as string, bar(group)]))
  const symbols = new Map<CardpoolColor, number>()
  const sources = new Map<CardpoolColor, number>()
  let size = 0
  let lands = 0
  let unknown = 0
  let withoutCost = 0
  let spells = 0
  let totalManaValue = 0

  for (const card of [...cards].sort((left, right) => left.name.localeCompare(right.name))) {
    const { entry, quantity } = card
    size += quantity
    if (card.land) {
      lands += quantity
      for (const color of landColors(entry ?? { name: card.name }, identity)) sources.set(color, (sources.get(color) ?? 0) + quantity)
      fill(types.get(entry?.typeLine ? typeGroupForCard(entry.typeLine, false) : 'Land')!, card)
      continue
    }
    if (!entry?.typeLine || entry.manaValue === undefined) {
      unknown += quantity
      continue
    }
    fill(types.get(typeGroupForCard(entry.typeLine, false))!, card)
    fill(curve[Math.min(Math.floor(entry.manaValue), CURVE_MAX)]!, card)
    spells += quantity
    totalManaValue += entry.manaValue * quantity
    if (!entry.manaCost && entry.manaValue > 0) withoutCost += quantity
    for (const symbol of manaCostSymbols(entry.manaCost)) {
      // A hybrid symbol ({W/U}) asks for either colour and counts for both.
      for (const color of COLORS) {
        if (symbol.toUpperCase().split('/').includes(color)) symbols.set(color, (symbols.get(color) ?? 0) + quantity)
      }
    }
  }

  const allSymbols = [...symbols.values()].reduce((sum, count) => sum + count, 0)
  return {
    size,
    lands,
    averageManaValue: spells ? totalManaValue / spells : null,
    curve,
    types: [...types.values()].filter((entry) => entry.count > 0),
    colors: COLORS.filter((color) => identity.has(color) || symbols.has(color)).map((color) => ({
      color,
      symbols: symbols.get(color) ?? 0,
      symbolShare: allSymbols ? (symbols.get(color) ?? 0) / allSymbols : 0,
      lands: sources.get(color) ?? 0,
      landShare: lands ? (sources.get(color) ?? 0) / lands : 0,
    })),
    landOdds: landCountOdds(size, lands),
    unknown,
    withoutCost,
  }
}

/** Random cards off the shuffled library, every copy as likely as the next. */
export function drawOpeningHand(cards: LibraryCard[], drawn = OPENING_HAND_SIZE, random: () => number = Math.random) {
  const library = cards.flatMap((card) => Array.from({ length: card.quantity }, () => card))
  const hand: LibraryCard[] = []
  while (hand.length < drawn && library.length) hand.push(library.splice(Math.floor(random() * library.length), 1)[0]!)
  return hand
}
