// What the deck stats popup shows: the mana curve, card types, colours and land odds of a
// deck, and random opening hands. Everything counts the library: the cards you draw from,
// so without the commanders and the Maybeboard.

import {
  CARD_TYPE_GROUPS,
  cardNameKey,
  deckCardQuantity,
  isBasicLand,
  isLandEntry,
  manaCostSymbols,
  MAYBEBOARD_GROUP,
  resolveDeckCardGroup,
  typeGroupForCard,
  type CardpoolColor,
  type CardpoolDeck,
  type CardpoolEntry,
  type DeckCard,
} from '~/utils/cardpool'

export const OPENING_HAND_SIZE = 7
/** The last column of the mana curve is "7 or more". */
export const CURVE_MAX = 7
/** An opening hand with this many lands is usually worth keeping. */
export const KEEPABLE_LANDS = { min: 2, max: 5 } as const

/**
 * How often an opening hand should hold a land for a colour, when the basic lands are adjusted:
 * for a colour with one-drops, and for any other colour the deck needs.
 */
const ONE_DROP_CHANCE = 0.7
const COLOR_CHANCE = 0.5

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

/** The cards the deck draws from, its commanders and their colours. */
export function deckLibrary(deck: StatsDeck, entries: Map<string, CardpoolEntry>) {
  const cards: LibraryCard[] = []
  const identity = new Set<CardpoolColor>()
  const commanders: CardpoolEntry[] = []
  for (const card of deck.cards) {
    const entry = entries.get(cardNameKey(card.name))
    const group = resolveDeckCardGroup(card, deck, entry?.typeLine)
    if (group === MAYBEBOARD_GROUP) continue
    if (group === 'Commander') {
      for (const color of entry?.colorIdentity ?? []) identity.add(color)
      if (entry) commanders.push(entry)
      continue
    }
    cards.push({
      name: card.name,
      quantity: deckCardQuantity(card),
      entry,
      land: isLandEntry({ name: card.name, typeLine: entry?.typeLine }),
    })
  }
  return { cards, identity, commanders }
}

/** The colours a land can make or fetch; "any colour" means those of the deck. */
export function landColors(entry: Pick<CardpoolEntry, 'name' | 'typeLine' | 'oracleText' | 'colorIdentity'>, deckColors: Iterable<CardpoolColor>) {
  const found = new Set<CardpoolColor>()
  const addTypes = (text: string) => {
    for (const [type, color] of Object.entries(BASIC_TYPES)) {
      if (new RegExp(`\\b${type}\\b`, 'i').test(text)) found.add(color)
    }
  }
  // Basic lands by name: they count before their data has loaded, whatever printing it is of.
  if (isBasicLand(entry.name)) {
    addTypes(entry.name)
    return found
  }
  addTypes((entry.typeLine ?? '').split('//')[0] ?? '')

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

// ── Adjusting the basic lands ───────────────────────────────────────────────

export interface BasicLandPlan {
  /** The deck's cards with the new basic lands. */
  cards: DeckCard[]
  /** Copies per basic land that change. */
  changes: Array<{ name: string, from: number, to: number }>
  /** Per colour the deck needs: how often an opening hand has a land for it, 0 to 1. */
  chances: Array<{ color: CardpoolColor, chance: number }>
}

/** The colour of a basic land's mana, by its name; undefined for Wastes and other cards. */
function basicLandColor(name: string) {
  return isBasicLand(name) ? BASIC_TYPES[cardNameKey(name).replace('snow-covered ', '')] : undefined
}

const BASIC_NAMES: Record<CardpoolColor, string> = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' }

/** The coloured mana symbols in a card's cost; one of each of its colours when the cost is not on file. */
function costSymbols(entry: CardpoolEntry): CardpoolColor[] {
  if (!entry.manaCost) return entry.manaValue ? entry.colorIdentity ?? [] : []
  return manaCostSymbols(entry.manaCost).flatMap((symbol) => COLORS.filter((color) => symbol.toUpperCase().split('/').includes(color)))
}

/**
 * Deals the deck's basic lands out anew, as many as it plays now, so that the lands for each
 * colour match its part of the mana symbols, the commanders' included. A colour is then raised to a fair chance of a land
 * in the opening hand (a higher one when the deck has one-drops of it), as far as the others can
 * spare lands. The other lands stay and count with the colours they make.
 * Null when there is nothing to choose: no basic lands, or fewer than two colours needed.
 */
export function planBasicLands(deck: StatsDeck, entries: Map<string, CardpoolEntry>): BasicLandPlan | null {
  const { cards, identity, commanders } = deckLibrary(deck, entries)
  const size = cards.reduce((sum, card) => sum + card.quantity, 0)
  const symbols = [...commanders, ...cards.flatMap((card) => (card.entry && !card.land ? [card.entry] : []))].flatMap(costSymbols)
  const need = COLORS.map((color) => ({ color, symbols: symbols.filter((symbol) => symbol === color).length }))
    .filter((entry) => entry.symbols > 0)
  const total = cards.reduce((sum, card) => sum + (basicLandColor(card.name) ? card.quantity : 0), 0)
  if (need.length < 2 || total === 0) return null

  // Symbols paid with this colour alone: a {B/R} one-drop does not ask for either land.
  const hasOneDrop = (color: CardpoolColor) => cards.some(({ entry, land }) => !land && entry?.manaValue === 1
    && manaCostSymbols(entry.manaCost).some((symbol) => symbol.toUpperCase() === color))
  const landChance = (lands: number) => 1 - landCountOdds(size, lands)[0]!
  const colors = need.map(({ color, symbols }) => {
    const wanted = hasOneDrop(color) ? ONE_DROP_CHANCE : COLOR_CHANCE
    let floor = 0
    while (floor < size && landChance(floor) < wanted) floor++
    const lands = cards.reduce((sum, card) => sum + (card.land && !basicLandColor(card.name)
      && landColors(card.entry ?? { name: card.name }, identity).has(color) ? card.quantity : 0), 0)
    return { color, symbols, floor, lands, basics: 0 }
  })

  // One basic at a time to the colour with the most mana symbols per land.
  for (let dealt = 0; dealt < total; dealt++) {
    const next = colors.reduce((best, entry) => (entry.symbols / (entry.lands + 1) > best.symbols / (best.lands + 1) ? entry : best))
    next.basics++
    next.lands++
  }

  // Colours short of their chance get lands from those above theirs, but never overtake a colour
  // the deck needs more.
  for (let moved = true; moved;) {
    moved = false
    for (const short of colors.filter((entry) => entry.lands < entry.floor).sort((left, right) => left.lands - right.lands)) {
      const giver = colors
        .filter((entry) => entry.basics > 0 && entry.lands > entry.floor && (entry.symbols < short.symbols || entry.lands - 1 > short.lands))
        .sort((left, right) => (right.lands - right.floor) - (left.lands - left.floor))[0]
      if (!giver) continue
      giver.basics--
      giver.lands--
      short.basics++
      short.lands++
      moved = true
      break
    }
  }

  const chances = colors.map(({ color, lands }) => ({ color, chance: landChance(lands) }))
  return { ...withBasicLands(deck, new Map(colors.map((entry) => [entry.color, entry.basics]))), chances }
}

/** The deck's cards with this many basic lands of each colour; colours left out get none. */
function withBasicLands(deck: StatsDeck, wanted: Map<CardpoolColor, number>): Pick<BasicLandPlan, 'cards' | 'changes'> {
  const inLibrary = (card: DeckCard) => Boolean(basicLandColor(card.name)) && card.group !== MAYBEBOARD_GROUP
  const isSnow = (card: DeckCard) => cardNameKey(card.name).startsWith('snow-covered ')
  const basics = deck.cards.filter(inLibrary)
  // A new kind of basic is snow-covered when the deck plays only such basics.
  const snow = basics.length > 0 && basics.every(isSnow)

  const counts = new Map<string, number>()
  for (const color of COLORS) {
    const own = basics.filter((card) => basicLandColor(card.name) === color)
    const now = own.reduce((sum, card) => sum + deckCardQuantity(card), 0)
    let change = (wanted.get(color) ?? 0) - now
    own.forEach((card, index) => {
      const have = deckCardQuantity(card)
      // More go to the first of them; fewer are taken from one after the other.
      const next = change > 0 ? (index === 0 ? have + change : have) : Math.max(0, have + change)
      if (change < 0) change += have - next
      counts.set(cardNameKey(card.name), next)
    })
    if (!own.length && change > 0) counts.set(cardNameKey(`${snow ? 'Snow-Covered ' : ''}${BASIC_NAMES[color]}`), change)
  }

  const changes: BasicLandPlan['changes'] = []
  const cards = deck.cards.flatMap((card) => {
    const to = counts.get(cardNameKey(card.name))
    if (to === undefined) return [card]
    counts.delete(cardNameKey(card.name))
    // A basic waiting on the Maybeboard moves into the deck when it is needed.
    const from = inLibrary(card) ? deckCardQuantity(card) : 0
    if (from !== to) changes.push({ name: card.name, from, to })
    return to > 0 ? [{ ...card, group: inLibrary(card) ? card.group : '', quantity: to }] : []
  })
  for (const color of COLORS) {
    for (const name of [BASIC_NAMES[color], `Snow-Covered ${BASIC_NAMES[color]}`]) {
      const to = counts.get(cardNameKey(name))
      if (!to) continue
      changes.push({ name, from: 0, to })
      cards.push({ name, group: '', quantity: to })
    }
  }
  return { cards, changes }
}

/** Random cards off the shuffled library, every copy as likely as the next. */
export function drawOpeningHand(cards: LibraryCard[], drawn = OPENING_HAND_SIZE, random: () => number = Math.random) {
  const library = cards.flatMap((card) => Array.from({ length: card.quantity }, () => card))
  const hand: LibraryCard[] = []
  while (hand.length < drawn && library.length) hand.push(library.splice(Math.floor(random() * library.length), 1)[0]!)
  return hand
}
