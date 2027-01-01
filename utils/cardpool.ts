/**
 * A single card a player owns. The cardpool feature is being built out; this
 * shape is what the Cardpool panel on the player page renders, so the data
 * source (API, import, looster openings, ...) only has to produce these.
 */
export type CardpoolRarity = 'common' | 'uncommon' | 'rare' | 'mythic' | 'special'

/** W, U, B, R, G for coloured cards; an empty array is colourless. */
export type CardpoolColor = 'W' | 'U' | 'B' | 'R' | 'G'

/** One printing of a card: the Scryfall id when known, otherwise its set (and number). */
export interface CardPrinting {
  id?: string
  set: string
  collectorNumber?: string
}

/**
 * Where a copy came from, when the player said so on adding it. Looster copies
 * also remember their purchase (purchaseId).
 * - looster: opened from a Looster bought in the shop
 * - draft: shown as "Event-Set": boosters from a league draft or sealed event, up to
 *   EVENT_SET_BOOSTERS per event (utils/leagueEvents); they wait for an admin like irregular cards
 * - initial: the booster display the player started the league with
 * - irregular: from outside the league; an admin has to confirm it (see irregular)
 * - shop: a single card bought in the shop; only a purchase adds it, players cannot name it as a source
 */
export type CardSource = 'looster' | 'draft' | 'initial' | 'irregular' | 'shop'

export const CARD_SOURCES: CardSource[] = ['looster', 'draft', 'initial', 'irregular', 'shop']

/** Sources whose copies come in flagged (irregular) and wait for an admin before a deck may play them. */
export const PENDING_CARD_SOURCES: CardSource[] = ['draft', 'irregular']

export function sourceAwaitsAdmin(kind: CardSource | null | undefined) {
  return Boolean(kind) && PENDING_CARD_SOURCES.includes(kind!)
}

export const CARD_SOURCE_LABELS: Record<CardSource, string> = {
  looster: 'Looster',
  draft: 'Event-Set',
  initial: 'Starting set',
  irregular: 'Irregular',
  shop: 'Shop',
}

/** One physical copy in a cardpool. Looster cards remember the purchase they came from. */
export interface CardpoolCardRecord {
  name: string
  printing?: CardPrinting
  source?: CardSource
  /**
   * Irregular copy waiting for an admin to confirm its legality. Until then it
   * cannot go into a deck. Confirming removes the flag (the source stays).
   */
  irregular?: boolean
  /** The owner marked this copy as foil. */
  foil?: boolean
  /** When it was marked foil (server only; copies marked before this was kept have none). Goes along in trades. */
  foilAt?: Date
  purchaseId?: string
  /**
   * The copy was in the pool before its purchase was tracked, so it may have
   * another source: dropping the purchase keeps it instead of removing it.
   */
  claimed?: boolean
}

export interface CardpoolEntry {
  id: string
  name: string
  quantity: number
  /** The printing shown for this card (the first copy's). */
  printing?: CardPrinting
  scryfallUri?: string
  setCode?: string
  setName?: string
  collectorNumber?: string
  colors?: CardpoolColor[]
  typeLine?: string
  manaValue?: number
  rarity?: CardpoolRarity
  foil?: boolean
  /** How many of the copies are foil (foil: at least one). */
  foilCopies?: number
  imageUrl?: string
  acquiredAt?: string
  /** Shown to other players: the card sits on one of the owner's Maybeboards. */
  reserved?: boolean
  /** Shown to other players: a deck plays the card (which one stays private). */
  inDeck?: boolean
  /** Basic lands: every player has as many as they need. */
  unlimited?: boolean
  /** Copies still waiting for an admin to confirm them (irregular cards). */
  irregular?: number
  /** The card data could not be found on Scryfall (usually a typo in the name). */
  missing?: boolean
  /** Commander colour identity; undefined until the card data has loaded. */
  colorIdentity?: CardpoolColor[]
  /** Legendary creature, or a card that says it can be your commander. */
  canBeCommander?: boolean
  /** Mana cost of the front face, e.g. "{2}{W}{U}". */
  manaCost?: string
  /** Rules text, searched by the cardpool filter. */
  oracleText?: string
  /** How the card can share the command zone with a second commander. */
  pairing?: CommanderPairing
  /** On the official game changer list: takes a slot in every deck that plays it. */
  gameChanger?: boolean
  /** On the season's Commander ban list: it cannot go into a deck. */
  banned?: boolean
  /** The pool's cards this one makes a listed 2-card combo with: each pair takes a slot in a deck that plays both. */
  comboPartners?: ComboPartner[]
}

/** The other half of a 2-card combo on the league's list. */
export interface ComboPartner {
  name: string
  /** The pair is only a combo when this one of the two leads the deck. */
  commander?: string
}

// ── Two commanders: Partner and its relatives ───────────────────────────────

export interface CommanderPairing {
  /** "Partner", "Partner—<group>" or "Friends forever": pairs with any card of the same group. */
  partnerGroup?: string
  /** "Partner with <name>": pairs with that card only. */
  partnerWith?: string
  /** "Choose a Background" / "Doctor's companion": pairs with a card of that kind. */
  chooses?: 'background' | 'doctor'
  /** A Background, or a Time Lord Doctor: what a chooser pairs with. */
  is?: 'background' | 'doctor'
}

/** Joins two commanders into one deck name ("A & B"); isCommanderCard splits it again. */
export const COMMANDER_NAME_JOINER = ' & '

/** Reads the pairing abilities from a card's type line and rules text. */
export function commanderPairing(typeLine = '', oracleText = ''): CommanderPairing | undefined {
  const pairing: CommanderPairing = {}
  const front = (typeLine.split('//')[0] ?? '').toLowerCase()
  if (front.includes('enchantment') && /\bbackground\b/.test(front)) pairing.is = 'background'
  if (front.includes('creature') && front.includes('time lord') && /\bdoctor\b/.test(front)) pairing.is = 'doctor'

  for (const rawLine of oracleText.split('\n')) {
    // Without reminder text: "Partner (You can have two commanders …)" → "Partner".
    const line = rawLine.replace(/\s*\(.*\)\s*$/, '').trim()
    let match: RegExpExecArray | null
    if ((match = /^partner with (.+)$/i.exec(line))) pairing.partnerWith = match[1]!.trim()
    else if ((match = /^partner\s*[—–-]\s*(.+)$/i.exec(line))) pairing.partnerGroup = `partner:${match[1]!.trim().toLowerCase()}`
    else if (/^partner$/i.test(line)) pairing.partnerGroup = 'partner'
    else if (/^friends forever$/i.test(line)) pairing.partnerGroup = 'friends forever'
    else if (/^choose a background$/i.test(line)) pairing.chooses = 'background'
    else if (/^doctor['’]s companion$/i.test(line)) pairing.chooses = 'doctor'
  }
  return Object.keys(pairing).length ? pairing : undefined
}

/** Whether two cards may lead a deck together. */
export function canPairCommanders(
  left: Pick<CardpoolEntry, 'name' | 'pairing'>,
  right: Pick<CardpoolEntry, 'name' | 'pairing'>,
) {
  if (cardNameKey(left.name) === cardNameKey(right.name)) return false
  const a = left.pairing
  const b = right.pairing
  if (!a || !b) return false
  if (a.partnerWith && cardNameKey(a.partnerWith) === cardNameKey(right.name)) return true
  if (b.partnerWith && cardNameKey(b.partnerWith) === cardNameKey(left.name)) return true
  if (a.partnerGroup && a.partnerGroup === b.partnerGroup) return true
  if (a.chooses && a.chooses === b.is) return true
  if (b.chooses && b.chooses === a.is) return true
  return false
}

// ── Mana symbols ─────────────────────────────────────────────────────────────

/** Scryfall's mana symbol artwork: "W", "2", "W/U" … */
export function manaSymbolUrl(symbol: string) {
  return `https://svgs.scryfall.io/card-symbols/${symbol.replace(/\//g, '').toUpperCase()}.svg`
}

/** "{2}{W}{U}" → ["2", "W", "U"]; only the front face of a double-faced card. */
export function manaCostSymbols(cost: string | undefined) {
  const front = (cost ?? '').split('//')[0] ?? ''
  return [...front.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]!)
}

export type CardpoolColorFilter = CardpoolColor | 'C' | 'M'

export type CardpoolSortKey = 'color' | 'name' | 'quantity' | 'rarity' | 'manaValue' | 'set' | 'recent'

/** The cardpool's default order: colour (WUBRG, multicolour, colourless), then mana value. */
export const DEFAULT_CARDPOOL_SORT: CardpoolSortKey = 'color'

const COLOR_ORDER: CardpoolColor[] = ['W', 'U', 'B', 'R', 'G']

/** Mono colours in WUBRG order, then multicolour (fewer colours first), then colourless. */
function colorSortRank(entry: CardpoolEntry) {
  const colors = entry.colors ?? []
  if (colors.length === 0) return [7, 0] as const
  if (colors.length === 1) return [COLOR_ORDER.indexOf(colors[0]!), 0] as const
  const combination = colors.reduce((sum, color) => sum + (1 << COLOR_ORDER.indexOf(color)), 0)
  return [5 + colors.length / 10, combination] as const
}

const RARITY_ORDER: Record<CardpoolRarity, number> = {
  special: 0,
  mythic: 1,
  rare: 2,
  uncommon: 3,
  common: 4,
}

export function matchesCardpoolColorFilters(entry: CardpoolEntry, filters: Set<CardpoolColorFilter>) {
  if (filters.size === 0) return true
  const colors = entry.colors ?? []
  if (filters.has('C') && colors.length === 0) return true
  if (filters.has('M') && colors.length > 1) return true
  return colors.some((color) => filters.has(color))
}

/** Mana value filter buckets; the last one is "6 or more". */
export const MANA_VALUE_FILTERS = [0, 1, 2, 3, 4, 5, 6] as const
export const MANA_VALUE_FILTER_MAX = 6

export function matchesManaValueFilters(entry: CardpoolEntry, filters: Set<number>) {
  if (filters.size === 0) return true
  // Cards whose data has not loaded yet have no mana value and match no bucket.
  if (entry.manaValue === undefined) return false
  return filters.has(Math.min(Math.floor(entry.manaValue), MANA_VALUE_FILTER_MAX))
}

/** Lands by their type line; basic lands by name, so they count before their data has loaded. */
export function isLandEntry(entry: Pick<CardpoolEntry, 'name' | 'typeLine'>) {
  const front = (entry.typeLine ?? '').split('//')[0] ?? ''
  return /\bland\b/i.test(front) || isBasicLand(entry.name)
}

/** What the cardpool's type filter offers: every card that can lead a deck, then the main card types. */
export const CARDPOOL_TYPE_FILTERS = [
  'Commander',
  'Creature',
  'Planeswalker',
  'Battle',
  'Instant',
  'Sorcery',
  'Artifact',
  'Enchantment',
  'Land',
] as const
export type CardpoolTypeFilter = typeof CARDPOOL_TYPE_FILTERS[number]

/** A card that can lead a deck right now: neither banned nor waiting for an admin's confirmation. */
export function canLeadDeck(entry: Pick<CardpoolEntry, 'canBeCommander' | 'banned' | 'quantity' | 'irregular' | 'unlimited'>) {
  return Boolean(entry.canBeCommander) && !entry.banned && !isIrregularCard(entry)
}

/** Whether a card's front face has the type; an Artifact Creature counts as both. */
export function matchesCardTypeFilter(entry: CardpoolEntry, type: CardpoolTypeFilter | 'all') {
  if (type === 'all') return true
  if (type === 'Commander') return canLeadDeck(entry)
  if (type === 'Land') return isLandEntry(entry)
  const front = (entry.typeLine ?? '').split('//')[0] ?? ''
  return new RegExp(`\\b${type}\\b`, 'i').test(front)
}

/**
 * One search term. A leading "!" negates it: the card must not match.
 * "type:" (or "t:") looks only at the type line, e.g. "type: creature", "!t: legendary".
 */
export interface CardpoolQueryTerm {
  text: string
  negate: boolean
  field?: 'type'
}

const TYPE_FIELD = /^(?:type|t)\s*:\s*/

/**
 * Search text as alternatives of required terms: "|" separates alternatives (OR),
 * "+" joins terms that must all match (AND) and binds tighter, so
 * "type: creature + graveyard | artifact" is (a creature with "graveyard" anywhere
 * on it) OR artifact. "!in deck" matches the cards a term does not. Empty terms
 * and alternatives are dropped; no alternatives means no search.
 */
export function parseCardpoolQuery(query: string): CardpoolQueryTerm[][] {
  return query
    .toLowerCase()
    .split('|')
    .map((alternative) =>
      alternative
        .split('+')
        .map((raw): CardpoolQueryTerm => {
          let text = raw.trim()
          const negate = text.startsWith('!')
          if (negate) text = text.slice(1).trim()
          const field = TYPE_FIELD.exec(text)
          return field ? { text: text.slice(field[0].length).trim(), negate, field: 'type' } : { text, negate }
        })
        .filter((term) => term.text),
    )
    .filter((terms) => terms.length > 0)
}

/** "fdn%": a set code with a "%" after it asks for the set's checklist. */
const SET_CHECKLIST_TERM = /(?<=^|[+|\s])((?=[a-z0-9]*[a-z])[a-z0-9]{2,6})%(?=$|[\s+|])/i

/**
 * Pulls a set checklist term ("FDN%") out of a search: the set code, and the
 * rest of the search, which still filters the checklist ("fdn% + creature").
 * Null when the search has no such term.
 */
export function parseSetChecklistQuery(query: string): { setCode: string, query: string } | null {
  const match = SET_CHECKLIST_TERM.exec(query)
  if (!match) return null
  const rest = (query.slice(0, match.index) + query.slice(match.index + match[0].length))
    .replace(/\+\s*\+/g, '+')
    .replace(/^[\s+]+|[\s+]+$/g, '')
  return { setCode: match[1]!.toLowerCase(), query: rest }
}

/**
 * Whether a card's name, type line, rules text, set or tags (such as "in deck"
 * or "irregular", given by the caller as they depend on who is looking) match a parsed search.
 */
export function matchesCardpoolQuery(entry: CardpoolEntry, query: CardpoolQueryTerm[][], tags: string[] = []) {
  const haystack = [entry.name, entry.typeLine, entry.oracleText, entry.setName, entry.setCode, ...tags]
    .filter(Boolean)
    .join('\n')
    .toLowerCase()
  const typeLine = (entry.typeLine ?? '').toLowerCase()
  return query.some((terms) =>
    terms.every((term) => (term.field === 'type' ? typeLine : haystack).includes(term.text) !== term.negate),
  )
}

export function filterCardpool(
  entries: CardpoolEntry[],
  options: {
    query: string
    colors: Set<CardpoolColorFilter>
    rarity: CardpoolRarity | 'all'
    manaValues?: Set<number>
    cardType?: CardpoolTypeFilter | 'all'
    /** Searchable tags of a card, e.g. "in deck", "maybeboard", "irregular". */
    tags?: (entry: CardpoolEntry) => string[]
  },
) {
  const query = parseCardpoolQuery(options.query)
  return entries.filter((entry) => {
    if (options.cardType && !matchesCardTypeFilter(entry, options.cardType)) return false
    if (query.length && !matchesCardpoolQuery(entry, query, options.tags?.(entry))) return false
    if (options.rarity !== 'all' && entry.rarity !== options.rarity) return false
    if (options.manaValues && !matchesManaValueFilters(entry, options.manaValues)) return false
    return matchesCardpoolColorFilters(entry, options.colors)
  })
}

export function sortCardpool(entries: CardpoolEntry[], sortKey: CardpoolSortKey) {
  const sorted = [...entries]
  sorted.sort((left, right) => {
    switch (sortKey) {
      case 'color': {
        const [leftGroup, leftCombination] = colorSortRank(left)
        const [rightGroup, rightCombination] = colorSortRank(right)
        return leftGroup - rightGroup
          || leftCombination - rightCombination
          || (left.manaValue ?? 0) - (right.manaValue ?? 0)
          || left.name.localeCompare(right.name)
      }
      case 'quantity':
        return right.quantity - left.quantity || left.name.localeCompare(right.name)
      case 'rarity':
        return (RARITY_ORDER[left.rarity ?? 'common'] - RARITY_ORDER[right.rarity ?? 'common'])
          || left.name.localeCompare(right.name)
      case 'manaValue':
        return (left.manaValue ?? 0) - (right.manaValue ?? 0) || left.name.localeCompare(right.name)
      case 'set':
        return (left.setCode ?? '').localeCompare(right.setCode ?? '')
          || (left.collectorNumber ?? '').localeCompare(right.collectorNumber ?? '', undefined, { numeric: true })
      case 'recent':
        return (right.acquiredAt ?? '').localeCompare(left.acquiredAt ?? '')
      default:
        return left.name.localeCompare(right.name)
    }
  })
  return sorted
}

export function summarizeCardpool(allEntries: CardpoolEntry[]) {
  // The basic lands every player gets for free only count with copies actually owned.
  const entries = allEntries.filter((entry) => entry.quantity > 0)
  return {
    unique: entries.length,
    copies: entries.reduce((sum, entry) => sum + entry.quantity, 0),
    sets: new Set(entries.map((entry) => entry.setCode).filter(Boolean)).size,
    foils: entries.filter((entry) => entry.foil).reduce((sum, entry) => sum + entry.quantity, 0),
  }
}

// ── Decklists inside the cardpool ────────────────────────────────────────────
// A deck is a selection of cardpool cards for one commander. Every card sits in
// a group; an empty group means "automatic", i.e. grouped by its card type.

export const MAYBEBOARD_GROUP = 'Maybeboard'

// Deck building drags: a cardpool card onto the deck, or a deck card back to the
// cardpool. The data is the card key; the type tells, while dragging, where it came from.
export const DRAG_POOL_CARD = 'application/x-cardpool-card'
export const DRAG_DECK_CARD = 'application/x-deck-card'

/** Type groups in their default order. A card lands in the first one its type line matches. */
export const CARD_TYPE_GROUPS = [
  'Commander',
  'Creature',
  'Planeswalker',
  'Battle',
  'Instant',
  'Sorcery',
  'Artifact',
  'Enchantment',
  'Land',
  'Other',
] as const

export const DEFAULT_DECK_GROUPS: string[] = [...CARD_TYPE_GROUPS, MAYBEBOARD_GROUP]

export type DeckSortKey = 'name' | 'manaValue' | 'manual'

export interface DeckCard {
  name: string
  /** '' = automatic (by card type). Otherwise one of the deck's group names. */
  group: string
  /** Copies in the deck. Only basic lands may have more than one. */
  quantity?: number
  /**
   * The 2-card combos the card is part of: two cards sharing a number belong together.
   * One card can be in several (A + B and A + C), and each combo takes a slot.
   */
  combos?: number[]
  /** Older decks: a single combo number. Read as `combos`, never written again. */
  combo?: number
  /**
   * Skin: the Scryfall id of a printing this deck shows the card in, whatever
   * printing the cardpool holds. Only a look: the owner sees it in the deck,
   * every player at a table sees it there.
   */
  skin?: string
}

const SCRYFALL_ID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

/** A skin as stored: a Scryfall printing id (lower case), or undefined. */
export function normalizeDeckSkin(value: unknown): string | undefined {
  const id = String(value ?? '').trim()
  return SCRYFALL_ID.test(id) ? id.toLowerCase() : undefined
}

/** The front image of a skin; Scryfall builds it from the printing's id. */
export function deckSkinImageUrl(skin: string | undefined) {
  const id = normalizeDeckSkin(skin)
  return id ? `https://cards.scryfall.io/normal/front/${id[0]}/${id[1]}/${id}.jpg` : undefined
}

/** Commander decks are 100 cards: 99 plus the commander, or 98 plus two commanders (Partner, Background …). */
export const COMMANDER_DECK_SIZE = 99
export const COMMANDER_DECK_TOTAL = 100

/** Cards a deck needs besides its commanders: 99 for one commander, 98 for a pair. */
export function commanderDeckMainSize(commanderCount: number) {
  return COMMANDER_DECK_TOTAL - Math.min(2, Math.max(1, Math.floor(commanderCount) || 1))
}
export const MAX_BASIC_LAND_QUANTITY = 99

const BASIC_LAND_NAMES = new Set(
  ['plains', 'island', 'swamp', 'mountain', 'forest', 'wastes']
    .flatMap((name) => [name, `snow-covered ${name}`]),
)

/** Every cardpool holds these, as many as a deck needs. They cannot be traded. */
export const FREE_BASIC_LANDS = [
  'Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Wastes',
  'Snow-Covered Plains', 'Snow-Covered Island', 'Snow-Covered Swamp', 'Snow-Covered Mountain', 'Snow-Covered Forest', 'Snow-Covered Wastes',
] as const

export function isFreeBasicLand(name: string) {
  return FREE_BASIC_LANDS.some((land) => cardNameKey(land) === cardNameKey(name))
}

/** Cards that stay with the player who got them: never asked for, offered or handed over in a trade. */
const UNTRADABLE_CARDS = new Set(['The Prismatic Piper'].map(cardNameKey))

export function isUntradableCard(name: string) {
  return UNTRADABLE_CARDS.has(cardNameKey(name.split(' // ')[0] ?? name))
}

/** Neither a basic land (free for everyone) nor a card that stays with its player. */
export function isTradableCard(name: string) {
  return !isFreeBasicLand(name) && !isUntradableCard(name)
}

/** Why a card cannot be traded, for messages; '' when it can. */
export function untradableReason(name: string) {
  if (isFreeBasicLand(name)) return 'Basic lands are free for every player and cannot be traded'
  if (isUntradableCard(name)) return `${name} cannot be traded`
  return ''
}

/** Basic lands are told apart by name, so the server can check them without card data. */
export function isBasicLand(name: string) {
  return BASIC_LAND_NAMES.has(cardNameKey(name))
}

export function deckCardQuantity(card: Pick<DeckCard, 'name' | 'quantity'>) {
  if (!isBasicLand(card.name)) return 1
  const quantity = Math.floor(Number(card.quantity ?? 1))
  return Number.isFinite(quantity) ? Math.min(Math.max(quantity, 1), MAX_BASIC_LAND_QUANTITY) : 1
}

export interface CardpoolDeck {
  commanderName: string
  commanderNameKey: string
  archidektDeckId?: string
  retired?: boolean
  cards: DeckCard[]
  groups: string[]
  sortKey: DeckSortKey
  /** Chosen deck colour (#rrggbb); without one the deck gets an automatic colour. */
  color?: string
  /** The card set as commander. Without one, the card named like the deck's commander. */
  commander?: string
  /** The player's own name for the deck, to tell decks with the same commander apart. */
  name?: string
}

/** The card name that counts as this deck's commander. */
export function deckCommanderName(deck: Pick<CardpoolDeck, 'commanderName' | 'commander'>) {
  return deck.commander?.trim() || deck.commanderName
}

export const MAX_DECK_NAME_LENGTH = 60

/** What a deck is called on screen: its own name, else its commander ("Atraxa (2)" for copies). */
export function deckDisplayName(deck: Pick<CardpoolDeck, 'commanderName' | 'name'>) {
  return deck.name?.trim() || deck.commanderName
}

/** Automatic deck colours: distinct on the dark background and apart from the gilt accent. */
export const DECK_COLOR_PALETTE = [
  '#e05d5d',
  '#5da9e9',
  '#6cc070',
  '#b47ee5',
  '#f0904b',
  '#4fd1c5',
  '#e86fb0',
  '#d8c94a',
  '#8a9bf0',
  '#a3d65c',
  '#c98b5a',
  '#7fd4f5',
]

export function isValidDeckColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

/**
 * Colour per deck (by commanderNameKey). Chosen colours win; the rest take
 * palette colours in deck order, skipping ones already in use while any are left.
 */
export function resolveDeckColors(decks: Array<Pick<CardpoolDeck, 'commanderNameKey' | 'color'>>) {
  const colors = new Map<string, string>()
  const used = new Set<string>()
  for (const deck of decks) {
    if (!isValidDeckColor(deck.color)) continue
    colors.set(deck.commanderNameKey, deck.color)
    used.add(deck.color.toLowerCase())
  }
  let next = 0
  for (const deck of decks) {
    if (colors.has(deck.commanderNameKey)) continue
    const free = DECK_COLOR_PALETTE.filter((color) => !used.has(color))
    const color = free[0] ?? DECK_COLOR_PALETTE[next++ % DECK_COLOR_PALETTE.length]!
    colors.set(deck.commanderNameKey, color)
    used.add(color)
  }
  return colors
}

/**
 * What the cardpool route returns. The owner also gets their decks; others see
 * every card too, flagged when a deck plays it, but never which deck.
 */
export interface CardpoolResponse {
  playerName: string
  isOwner: boolean
  cards: Array<{
    name: string
    quantity: number
    reserved?: boolean
    inDeck?: boolean
    unlimited?: boolean
    /** Copies waiting for an admin's confirmation. */
    irregular?: number
    /** How many of the copies are foil. */
    foil?: number
    printing?: CardPrinting
    /** Owner only: every printing owned, when the copies are of several. */
    printings?: CardPrinting[]
    /** On the official game changer list. */
    gameChanger?: boolean
    /** On the season's Commander ban list. */
    banned?: boolean
    /** Cards of the same pool it makes a listed 2-card combo with. */
    comboPartners?: ComboPartner[]
  }>
  decks?: CardpoolDeck[]
  /** Owner only: game changers and 2-card combos each deck may hold (one, plus those bought in the shop). */
  deckSlots?: number
  /** Owner only: the cardpool's market value in cents (see server/utils/cardPrices). */
  valueCents?: number
}

/** Every active player's cardpool as other players see it, for the all-players Cardpool page. */
export interface CardpoolOverviewResponse {
  players: Array<{
    playerName: string
    cards: CardpoolResponse['cards']
  }>
  /** Market value in cents of all these players' cardpools together (see server/utils/cardPrices). */
  valueCents?: number
}

/**
 * A card whose copies are all irregular: it cannot go into a deck until an
 * admin confirms one of them. A single regular copy is enough for any deck.
 */
export function isIrregularCard(card: { quantity?: number, irregular?: number, unlimited?: boolean }) {
  if (card.unlimited) return false
  const irregular = card.irregular ?? 0
  return irregular > 0 && irregular >= (card.quantity ?? 0)
}

export function cardNameKey(name: string) {
  return name.trim().toLowerCase()
}

export function isDefaultDeckGroup(group: string) {
  return DEFAULT_DECK_GROUPS.includes(group)
}

/**
 * Groups a deck always has: the commander, the catch-all for cards whose type
 * group was deleted, and the Maybeboard. Every other group can be deleted.
 */
export const REQUIRED_DECK_GROUPS: string[] = ['Commander', 'Other', MAYBEBOARD_GROUP]

export function isRequiredDeckGroup(group: string) {
  return REQUIRED_DECK_GROUPS.includes(group)
}

/**
 * Brings a stored group order up to date: unknown or duplicate names are
 * dropped and the required groups are always there. A deck without stored
 * groups gets all default groups; once groups are stored, a missing type group
 * means the player deleted it.
 */
export function normalizeDeckGroups(groups: string[] | undefined) {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of groups ?? []) {
    const group = String(raw ?? '').trim().slice(0, 40)
    if (!group || seen.has(group.toLowerCase())) continue
    seen.add(group.toLowerCase())
    result.push(group)
  }
  const wanted = result.length ? REQUIRED_DECK_GROUPS : DEFAULT_DECK_GROUPS
  for (const group of DEFAULT_DECK_GROUPS) {
    if (!wanted.includes(group) || seen.has(group.toLowerCase())) continue
    // Missing type groups go in front of the Maybeboard, a missing Maybeboard goes last.
    const maybeIndex = result.indexOf(MAYBEBOARD_GROUP)
    if (group !== MAYBEBOARD_GROUP && maybeIndex !== -1) result.splice(maybeIndex, 0, group)
    else result.push(group)
    seen.add(group.toLowerCase())
  }
  return result
}

/** The single names in a commander name that may hold partners ("A // B", "A & B", "A + B"). */
export function splitCommanderNames(commanderName: string) {
  return commanderName.split(/\s*(?:\/\/|\/|&|\+)\s*/).map((name) => name.trim()).filter(Boolean)
}

/** Commander names may hold partners ("A // B", "A & B", "A + B"). */
export function isCommanderCard(cardName: string, commanderName: string) {
  const card = cardNameKey(cardName)
  if (!card) return false
  const parts = splitCommanderNames(commanderName).map(cardNameKey)
  return cardNameKey(commanderName) === card || parts.includes(card)
}

export function typeGroupForCard(typeLine: string | undefined, isCommander: boolean) {
  if (isCommander) return 'Commander'
  // Double-faced cards are grouped by their front face.
  const front = ((typeLine ?? '').split('//')[0] ?? '').toLowerCase()
  if (!front) return 'Other'
  if (front.includes('creature')) return 'Creature'
  if (front.includes('planeswalker')) return 'Planeswalker'
  if (front.includes('battle')) return 'Battle'
  if (front.includes('instant')) return 'Instant'
  if (front.includes('sorcery')) return 'Sorcery'
  // Before artifact / enchantment, so an "Artifact Land" counts as a land.
  if (front.includes('land')) return 'Land'
  if (front.includes('artifact')) return 'Artifact'
  if (front.includes('enchantment')) return 'Enchantment'
  return 'Other'
}

/** The type group a card falls into in this deck; "Other" when the deck deleted that group. */
export function deckTypeGroup(
  deck: Pick<CardpoolDeck, 'groups'>,
  typeLine: string | undefined,
  isCommander: boolean,
) {
  const group = typeGroupForCard(typeLine, isCommander)
  return deck.groups.includes(group) ? group : 'Other'
}

export function resolveDeckCardGroup(
  card: DeckCard,
  deck: Pick<CardpoolDeck, 'commanderName' | 'commander' | 'groups'>,
  typeLine?: string,
) {
  if (card.group && deck.groups.includes(card.group)) return card.group
  return deckTypeGroup(deck, typeLine, isCommanderCard(card.name, deckCommanderName(deck)))
}

export interface CardDeckUsage {
  /** Decks that play the card (anything but the Maybeboard). */
  decks: string[]
  /** Decks that hold the card on their Maybeboard only. */
  maybeboards: string[]
}

/**
 * Where each card is used. All decks share one physical copy, so a card in any
 * number of decks takes one copy out of the pool; the Maybeboard takes none.
 */
export function buildCardDeckUsage(decks: Array<Pick<CardpoolDeck, 'commanderName' | 'cards'>>) {
  const usage = new Map<string, CardDeckUsage>()
  for (const deck of decks) {
    for (const card of deck.cards) {
      const key = cardNameKey(card.name)
      const entry = usage.get(key) ?? { decks: [], maybeboards: [] }
      const target = card.group === MAYBEBOARD_GROUP ? entry.maybeboards : entry.decks
      if (!target.includes(deck.commanderName)) target.push(deck.commanderName)
      usage.set(key, entry)
    }
  }
  for (const entry of usage.values()) {
    entry.maybeboards = entry.maybeboards.filter((name) => !entry.decks.includes(name))
  }
  return usage
}

export function availableCopies(quantity: number, usage: CardDeckUsage | undefined) {
  return Math.max(0, quantity - (usage && usage.decks.length > 0 ? 1 : 0))
}

// ── Game changer / combo slots ───────────────────────────────────────────────
// Every deck has a number of slots (from Season 2 one, more from the shop). A
// game changer takes one, the commander too, and so does each 2-card combo. A
// card may be part of several combos (A + B, A + C), each taking its own slot,
// and a game changer in a combo takes two: one for itself, one for the combo.
// The Maybeboard is not part of the deck, so its cards take none.
// Combos on the league's list (server/data/combos.json) count as soon as both
// cards are in the deck; they are worked out here and never stored. Any other
// combo is marked by hand, which is what a deck card's `combos` holds.

/** A combo is two cards; a marked card without its second one is still open and takes no slot. */
export const COMBO_SIZE = 2

/** The combos a deck card is part of, by number; older decks stored only one. */
export function deckCardCombos(card: Pick<DeckCard, 'combo' | 'combos'>): number[] {
  const numbers = [...(Array.isArray(card.combos) ? card.combos : []), ...(card.combo !== undefined && card.combo !== null ? [card.combo] : [])]
    .map(Number)
    .filter((combo) => Number.isInteger(combo) && combo > 0)
  return [...new Set(numbers)]
}

function withCombos<T extends DeckCard>(card: T, combos: number[]): T {
  const { combo: _legacy, combos: _old, ...rest } = card
  return (combos.length ? { ...rest, combos } : rest) as T
}

/** Card keys of each combo, by combo number. */
function comboMembers(cards: DeckCard[]) {
  const members = new Map<number, string[]>()
  for (const card of cards) {
    for (const combo of deckCardCombos(card)) members.set(combo, [...(members.get(combo) ?? []), cardNameKey(card.name)])
  }
  return members
}

/**
 * Keeps combo marks sound: only on cards that are in the deck (no Maybeboard,
 * no basic lands), at most two cards per combo, and the same two cards only once.
 */
export function normalizeDeckCombos<T extends DeckCard>(cards: T[]): T[] {
  const sizes = new Map<number, number>()
  const kept = cards.map((card) => {
    const eligible = card.group !== MAYBEBOARD_GROUP && !isBasicLand(card.name)
    const combos = eligible
      ? deckCardCombos(card).filter((combo) => {
          const size = sizes.get(combo) ?? 0
          if (size >= COMBO_SIZE) return false
          sizes.set(combo, size + 1)
          return true
        })
      : []
    return withCombos(card, combos)
  })

  // The same pair marked twice is one combo.
  const seenPairs = new Set<string>()
  const duplicates = new Set<number>()
  for (const [combo, keys] of comboMembers(kept)) {
    if (keys.length < COMBO_SIZE) continue
    const pair = [...keys].sort().join('|')
    if (seenPairs.has(pair)) duplicates.add(combo)
    else seenPairs.add(pair)
  }
  if (duplicates.size === 0) return kept
  return kept.map((card) => withCombos(card, deckCardCombos(card).filter((combo) => !duplicates.has(combo))))
}

/** The combo still waiting for its second card, if any: its number and the card's key. */
export function openDeckCombo(cards: DeckCard[]): { combo: number, key: string } | null {
  for (const [combo, keys] of comboMembers(cards)) {
    if (keys.length < COMBO_SIZE && keys[0]) return { combo, key: keys[0] }
  }
  return null
}

/**
 * Marks a deck card as part of a combo: it completes the combo still waiting for
 * its second card, else it starts a new one. A card already in other combos can
 * start or join another one (A + B, then A + C). Nothing changes when the card is
 * the one waiting, or when the two already are a combo.
 */
export function addToCombo(cards: DeckCard[], key: string): DeckCard[] {
  const members = comboMembers(cards)
  const open = openDeckCombo(cards)
  if (open?.key === key) return cards
  if (open) {
    const pair = [open.key, key].sort().join('|')
    const exists = [...members.values()].some((keys) => keys.length >= COMBO_SIZE && [...keys].sort().join('|') === pair)
    if (exists) return cards
  }
  const combo = open?.combo ?? Math.max(0, ...members.keys()) + 1
  return cards.map((card) => (cardNameKey(card.name) === key ? withCombos(card, [...deckCardCombos(card), combo]) : card))
}

/**
 * Takes a card out of a combo (or, without a number, out of all of its combos).
 * The combo is gone then: its other card keeps its other combos only.
 */
export function removeFromCombo(cards: DeckCard[], key: string, combo?: number): DeckCard[] {
  const card = cards.find((entry) => cardNameKey(entry.name) === key)
  if (!card) return cards
  const dropped = new Set(combo === undefined ? deckCardCombos(card) : [combo])
  return cards.map((entry) => {
    const combos = deckCardCombos(entry)
    return combos.some((number) => dropped.has(number))
      ? withCombos(entry, combos.filter((number) => !dropped.has(number)))
      : entry
  })
}

/** Why a deck card is marked. combo-open: waits for the second card, so it takes no slot yet. */
export interface DeckSlotMark {
  kind: 'game-changer' | 'combo' | 'combo-open' | 'banned'
  /** Short chip on the card, e.g. "Game changer" or "Combo". */
  label: string
  /** The chip where room is tight, e.g. "GC". */
  short: string
  /** The same in a sentence, for tooltips. */
  title: string
}

export interface DeckSlotUse {
  /** Slots taken: game changers (the commander included) plus complete combos. */
  used: number
  /** Marked cards by card key. */
  marks: Map<string, DeckSlotMark>
  /** What takes each slot, e.g. "Rhystic Study" or "Exquisite Blood + Sanguine Bond". */
  taken: string[]
  /** The card names in each slot: one for a game changer, two for a combo. */
  slots: string[][]
  /** The card waiting for the second card of its combo, if any. */
  openCombo?: string
  /**
   * Each card's complete combos: the combo's number and the other card's name, by card key.
   * listed: on the league's combo list, so it cannot be undone (its number is negative).
   */
  combosByCard: Map<string, Array<{ combo: number, partner: string, listed?: boolean }>>
}

const GAME_CHANGER_MARK: DeckSlotMark = { kind: 'game-changer', label: 'Game changer', short: 'GC', title: 'Game changer: takes a slot' }
const COMMANDER_GAME_CHANGER_MARK: DeckSlotMark = { kind: 'game-changer', label: 'Game changer', short: 'GC', title: 'Game changer as commander: takes a slot' }

/**
 * A game changer outside deck building gets the same mark as one in a deck's
 * slot, so the cardpool shows them at a glance. A mark already there stays.
 */
export function withGameChangerMark(entry: Pick<CardpoolEntry, 'gameChanger'>, decor: CardTileDecor): CardTileDecor {
  if (!entry.gameChanger || decor.slotMark) return decor
  return { ...decor, slotMark: { ...GAME_CHANGER_MARK, title: 'Game changer: takes a slot in a deck' }, title: `${decor.title}\nGame changer: takes a slot in a deck` }
}

const BANNED_LINE = 'Banned in Commander: it cannot go into a deck'
const BANNED_MARK: DeckSlotMark = { kind: 'banned', label: 'Banned', short: 'Banned', title: BANNED_LINE }

/**
 * A card on the season's ban list carries the "Banned" mark everywhere, in place
 * of any other: it never goes into a deck, so slots and combos do not matter for it.
 * blocked: greyed out as well, where cards are picked for a deck.
 */
export function withBannedMark(entry: Pick<CardpoolEntry, 'banned'>, decor: CardTileDecor, blocked = false): CardTileDecor {
  if (!entry.banned) return decor
  return { ...decor, slotMark: BANNED_MARK, title: `${decor.title}\n${BANNED_LINE}`, ...(blocked ? { blocked: true } : {}) }
}

/** The same for a card that makes a listed 2-card combo with another card of its pool. */
export function withComboMark(entry: Pick<CardpoolEntry, 'comboPartners'>, decor: CardTileDecor): CardTileDecor {
  if (!entry.comboPartners?.length) return decor
  const names = entry.comboPartners.map((partner) => partner.name)
  const shown = names.length > 5 ? `${names.slice(0, 5).join(', ')} and ${names.length - 5} more` : names.join(', ')
  const line = `2-card combo with ${shown}: takes a slot in a deck that plays both`
  const mark = decor.slotMark
  return {
    ...decor,
    slotMark: mark
      ? { ...mark, label: `${mark.label} · Combo`, short: `${mark.short} · Combo`, title: `${mark.title}\n${line}` }
      : { kind: 'combo', label: 'Combo', short: 'Combo', title: line },
    title: `${decor.title}\n${line}`,
  }
}

/** The listed combos of a card that count in a deck: the partner is played, and leads it where the combo asks for that. */
export function comboPartnersPlayed(
  entry: Pick<CardpoolEntry, 'comboPartners'> | undefined,
  played: { has: (key: string) => boolean },
  commanderName: string,
): ComboPartner[] {
  return (entry?.comboPartners ?? []).filter((partner) => played.has(cardNameKey(partner.name))
    && (!partner.commander || isCommanderCard(partner.commander, commanderName)))
}

const comboPairKey = (left: string, right: string) => [cardNameKey(left), cardNameKey(right)].sort().join('|')

export function deckSlotUse(
  deck: Pick<CardpoolDeck, 'cards'> & Partial<Pick<CardpoolDeck, 'commanderName' | 'commander'>>,
  cardData: Map<string, Pick<CardpoolEntry, 'gameChanger' | 'comboPartners'>>,
): DeckSlotUse {
  const marks = new Map<string, DeckSlotMark>()
  const slots: string[][] = []
  const combos = new Map<number, string[]>()
  const changers = new Set<string>()
  /** The deck's cards, the commanders included, by card key. */
  const played = new Map<string, string>()
  const commanderName = deck.commanderName ? deckCommanderName({ commanderName: deck.commanderName, commander: deck.commander }) : ''
  const isCommander = (name: string) => Boolean(commanderName) && isCommanderCard(name, commanderName)
  const addChanger = (name: string) => {
    const key = cardNameKey(name)
    if (changers.has(key)) return
    changers.add(key)
    slots.push([name])
    marks.set(key, isCommander(name) ? COMMANDER_GAME_CHANGER_MARK : GAME_CHANGER_MARK)
  }

  for (const card of deck.cards) {
    if (card.group === MAYBEBOARD_GROUP) continue
    played.set(cardNameKey(card.name), card.name)
    if (cardData.get(cardNameKey(card.name))?.gameChanger) addChanger(card.name)
    for (const combo of deckCardCombos(card)) combos.set(combo, [...(combos.get(combo) ?? []), card.name])
  }
  // A game changer as commander takes a slot, also when its card is not in the deck list.
  if (commanderName) {
    for (const name of splitCommanderNames(commanderName)) {
      if (!played.has(cardNameKey(name))) played.set(cardNameKey(name), name)
      if (cardData.get(cardNameKey(name))?.gameChanger) addChanger(name)
    }
  }

  // Combos on the league's list. Numbered below zero, apart from the ones marked by hand.
  const listed = new Map<string, string[]>()
  for (const [key, name] of played) {
    for (const partner of comboPartnersPlayed(cardData.get(key), played, commanderName)) {
      const other = played.get(cardNameKey(partner.name))!
      const pair = comboPairKey(name, other)
      if (!listed.has(pair)) listed.set(pair, [name, other])
    }
  }
  // The same pair marked by hand (before the list knew it) is one combo, not two.
  for (const [combo, names] of combos) {
    if (names.length >= COMBO_SIZE && listed.has(comboPairKey(names[0]!, names[1]!))) combos.delete(combo)
  }
  let listedNumber = 0
  for (const names of listed.values()) combos.set(--listedNumber, names)

  const complete = [...combos.entries()].filter(([, names]) => names.length >= COMBO_SIZE)
  const comboLabel = (combo: number) => complete.length > 1 ? `Combo ${complete.findIndex(([number]) => number === combo) + 1}` : 'Combo'
  const combosByCard: DeckSlotUse['combosByCard'] = new Map()
  const openByCard = new Set<string>()
  let openCombo: string | undefined
  for (const [combo, names] of combos) {
    if (names.length >= COMBO_SIZE) {
      slots.push(names)
      for (const name of names) {
        const key = cardNameKey(name)
        combosByCard.set(key, [...(combosByCard.get(key) ?? []), {
          combo, partner: names.find((other) => other !== name) ?? '', ...(combo < 0 ? { listed: true } : {}),
        }])
      }
    } else if (names[0]) {
      openCombo ??= names[0]
      openByCard.add(cardNameKey(names[0]))
    }
  }

  for (const key of new Set([...combosByCard.keys(), ...openByCard])) {
    const cardCombos = combosByCard.get(key) ?? []
    const labels = cardCombos.map(({ combo }) => comboLabel(combo))
    const lines = cardCombos.map(({ combo, partner }) => `${comboLabel(combo)}: 2-card combo with ${partner}, takes a slot`)
    if (openByCard.has(key)) {
      labels.push('Combo: 1 of 2')
      lines.push('Part of a 2-card combo: mark the second card to complete it')
    }
    const label = labels.length > 2 ? `${cardCombos.length} combos${openByCard.has(key) ? ' + 1 open' : ''}` : labels.join(' · ')
    const title = lines.join('\n')
    // A game changer in a combo is both: the card itself takes a slot, and so does each combo.
    const changerMark = marks.get(key)
    marks.set(key, changerMark
      ? { kind: 'game-changer', label: `Game changer · ${label}`, short: `GC · ${label}`, title: `${changerMark.title}\n${title}` }
      : { kind: cardCombos.length ? 'combo' : 'combo-open', label, short: label, title })
  }

  return {
    used: slots.length,
    marks,
    taken: slots.map((names) => names.join(' + ')),
    slots,
    ...(openCombo ? { openCombo } : {}),
    combosByCard,
  }
}

// ── Card tile decoration ─────────────────────────────────────────────────────

export interface CardTileDot {
  color: string
  label: string
  /** Hollow dot: the card only sits on that deck's Maybeboard. */
  maybe?: boolean
}

/**
 * in-deck: the owner plays it in a deck. maybe: Maybeboard only. reserved: what others see for a Maybeboard card.
 * irregular: every copy waits for an admin's confirmation.
 */
/** owner: the all-players Cardpool, edged in its owner's colour (accentColor). */
export type CardTileHighlight = 'in-deck' | 'owner' | 'maybe' | 'reserved' | 'faulty' | 'irregular' | null

export interface CardTileDecor {
  highlight: CardTileHighlight
  label: string
  title: string
  /** Border colour for an in-deck card: the deck's colour when it is in exactly one deck. */
  accentColor?: string
  dots: CardTileDot[]
  /** Short chip for a card in an open trade, e.g. "Requested". */
  trade?: string
  /** Picked by the viewer (another player's cardpool: to request for trade). */
  selected?: boolean
  /** On the viewer's wantlist. */
  wanted?: boolean
  /** Own cardpool, "wanted by others" filter: the players who have the card on their wantlist. */
  wantedBy?: string[]
  /** The card is a game changer or combo piece of the deck on screen. */
  slotMark?: DeckSlotMark
  /** Greyed out: it cannot go into the deck being built (no slot left). */
  blocked?: boolean
  /** On a commander: how many cards of the cardpool could go into its deck. */
  deckCards?: number
}

// ── Commander rules ──────────────────────────────────────────────────────────

export type DeckCardData = Pick<CardpoolEntry, 'typeLine' | 'colorIdentity' | 'canBeCommander' | 'pairing'>
  & Partial<Pick<CardpoolEntry, 'quantity' | 'irregular' | 'unlimited' | 'gameChanger' | 'banned' | 'comboPartners'>>

const CARD_COLORS: CardpoolColor[] = ['W', 'U', 'B', 'R', 'G']

/** Only the five colours, in the order given. */
export function toCardpoolColors(values: string[] | undefined): CardpoolColor[] {
  return (values ?? []).filter((color): color is CardpoolColor => CARD_COLORS.includes(color as CardpoolColor))
}

/**
 * Counts the cards of a pool that could go into a deck led by the given
 * commanders: everything within their colour identity, each card once and the
 * commanders themselves left out. Free basic lands (everyone has as many as they
 * need), banned cards and cards waiting for confirmation do not count.
 */
export function createDeckCardCounter(pool: CardpoolEntry[]) {
  // Cards per colour identity: at most 32 of them, so a count never walks the whole pool.
  const counts = new Map<number, number>()
  const countedKeys = new Set<string>()
  const maskOf = (colors: CardpoolColor[]) => colors.reduce((mask, color) => mask | (1 << CARD_COLORS.indexOf(color)), 0)
  for (const entry of pool) {
    if (!entry.colorIdentity || entry.unlimited || entry.banned || isIrregularCard(entry)) continue
    const mask = maskOf(entry.colorIdentity)
    counts.set(mask, (counts.get(mask) ?? 0) + 1)
    countedKeys.add(cardNameKey(entry.name))
  }

  /** Undefined while a commander's colours are not known yet. */
  return (commanders: Array<Pick<CardpoolEntry, 'name' | 'colorIdentity'>>): number | undefined => {
    let identity = 0
    for (const commander of commanders) {
      if (!commander.colorIdentity) return undefined
      identity |= maskOf(commander.colorIdentity)
    }
    let total = 0
    for (const [mask, count] of counts) if ((mask & ~identity) === 0) total += count
    return total - commanders.filter((commander) => countedKeys.has(cardNameKey(commander.name))).length
  }
}

/** Puts the number of cards a commander's deck can choose from on its tile. */
export function withDeckCards(decor: CardTileDecor, count: number | undefined, whose: string): CardTileDecor {
  if (count === undefined) return decor
  const line = `${count} card${count === 1 ? '' : 's'} in ${whose} cardpool fit${count === 1 ? 's' : ''} its colours (basic lands not counted)`
  return { ...decor, deckCards: count, title: `${decor.title}\n${line}` }
}

/**
 * What the commander rules read from a card's catalog data. The front face
 * decides whether it can lead: a legendary creature, or a card that says so.
 * The Cardpool (validateDeck) and the play table's deck check share it.
 */
export function deckRuleData(card: { type_line?: string, oracle_text?: string, color_identity?: string[] }) {
  const frontType = (card.type_line ?? '').split('//')[0] ?? ''
  return {
    typeLine: card.type_line,
    colorIdentity: toCardpoolColors(card.color_identity),
    canBeCommander: (/legendary/i.test(frontType) && /creature/i.test(frontType)) || /can be your commander/i.test(card.oracle_text ?? ''),
    pairing: commanderPairing(card.type_line, card.oracle_text),
  } satisfies DeckCardData
}

/** One reason a deck is faulty. */
export interface DeckProblem {
  kind: 'commander' | 'singleton' | 'identity' | 'banned' | 'pending' | 'slots' | 'size'
  /** The same sentence as in issues. */
  text: string
  /** The cards behind it, where it names some. */
  cards?: string[]
}

export interface DeckValidation {
  valid: boolean
  /** Human-readable problems, most important first. */
  issues: string[]
  /** The same problems with their kind and cards, e.g. for the builder's "why faulty" tip. */
  problems: DeckProblem[]
  /** Game changer / combo slots: taken (one card or a 2-card combo each) against the deck's allowance. */
  slots: { used: number, allowed: number, taken: string[][] }
  /** Cards besides the commanders (basic lands with their quantity); Maybeboard excluded. */
  mainCount: number
  /** The cards the deck needs besides its commanders: 99, or 98 next to two commanders. */
  mainSize: number
  /** Names of the cards in the Commander group. */
  commanders: string[]
  /** Faulty cards by card key, with the reason. */
  faultyCards: Map<string, string>
  /** False while card data (types, colour identity) is still loading for some cards. */
  complete: boolean
}

/**
 * Basic commander rules: one commander that can lead a deck (or two that pair,
 * e.g. with Partner), 99 other cards (98 beside two commanders), a single copy of everything but basic
 * lands, and nothing outside the commanders' colour identity. On top, the
 * league's: nothing from the season's ban list, and no more game changers and
 * 2-card combos than the deck has slots. The Maybeboard is not part of the deck.
 */
export function validateDeck(
  deck: Pick<CardpoolDeck, 'commanderName' | 'commander' | 'groups' | 'cards'>,
  cardData: Map<string, DeckCardData>,
  slots = 1,
): DeckValidation {
  const problems: DeckProblem[] = []
  const flag = (kind: DeckProblem['kind'], text: string, cards?: string[]) => problems.push({ kind, text, ...(cards?.length ? { cards } : {}) })
  const faultyCards = new Map<string, string>()
  const commanders: string[] = []
  const playing: DeckCard[] = []
  let complete = true

  for (const card of deck.cards) {
    const data = cardData.get(cardNameKey(card.name))
    if (!data?.typeLine) complete = false
    const group = resolveDeckCardGroup(card, deck, data?.typeLine)
    if (group === MAYBEBOARD_GROUP) continue
    if (group === 'Commander') commanders.push(card.name)
    else playing.push(card)
  }

  // Commander(s): two only when they pair (Partner, Choose a Background …).
  const chosen = cardNameKey(deckCommanderName(deck))
  const dataOf = (name: string) => cardData.get(cardNameKey(name))
  let paired = false
  if (commanders.length === 2) {
    const [left, right] = commanders as [string, string]
    const leftData = dataOf(left)
    const rightData = dataOf(right)
    // Until both cards' data is in, the pair is given the benefit of the doubt.
    paired = !leftData?.typeLine || !rightData?.typeLine
      || canPairCommanders({ name: left, pairing: leftData.pairing }, { name: right, pairing: rightData.pairing })
  }
  if (commanders.length === 0) {
    flag('commander', 'No commander set')
  } else if (commanders.length > 1 && !paired) {
    flag('commander', commanders.length === 2
      ? `${commanders[0]} and ${commanders[1]} can't be commanders together`
      : `At most two commanders allowed (${commanders.length} set)`, commanders)
    const keep = commanders.find((name) => cardNameKey(name) === chosen)
      ?? commanders.find((name) => isCommanderCard(name, deckCommanderName(deck)))
      ?? commanders[0]
    for (const name of commanders) {
      if (name !== keep) faultyCards.set(cardNameKey(name), 'Second commander')
    }
  }
  const activeCommanders = commanders.filter((name) => !faultyCards.has(cardNameKey(name)))
  for (const name of activeCommanders) {
    const data = dataOf(name)
    // A Background (or the Doctor's companion's Doctor) only leads next to its partner.
    if (data?.typeLine && !data.canBeCommander && !(paired && data.pairing?.is)) {
      flag('commander', `${name} can't be a commander`, [name])
      faultyCards.set(cardNameKey(name), 'Not a legal commander')
    }
  }
  const commanderLabel = activeCommanders.join(COMMANDER_NAME_JOINER)

  // Singleton (basic lands excepted)
  const duplicates = playing.filter((card) => !isBasicLand(card.name) && (card.quantity ?? 1) > 1)
  for (const card of duplicates) faultyCards.set(cardNameKey(card.name), 'Only one copy allowed')
  if (duplicates.length) flag('singleton', `${duplicates.length} card${duplicates.length === 1 ? '' : 's'} with more than one copy`, duplicates.map((card) => card.name))

  // Colour identity: the commanders' together, once all of them are known.
  const identities = activeCommanders.map((name) => dataOf(name)?.colorIdentity)
  const identity = identities.length && identities.every(Boolean) ? identities.flatMap((colors) => colors!) : undefined
  if (identity) {
    const outside: string[] = []
    for (const card of playing) {
      const colors = cardData.get(cardNameKey(card.name))?.colorIdentity
      if (!colors || colors.every((color) => identity.includes(color))) continue
      outside.push(card.name)
      faultyCards.set(cardNameKey(card.name), 'Outside colour identity')
    }
    if (outside.length) flag('identity', `${outside.length} card${outside.length === 1 ? '' : 's'} outside ${commanderLabel}'s colour identity`, outside)
  }

  // The season's ban list, commanders included.
  const banned = [...commanders, ...playing.map((card) => card.name)].filter((name) => cardData.get(cardNameKey(name))?.banned)
  for (const name of banned) faultyCards.set(cardNameKey(name), 'Banned in Commander')
  if (banned.length) flag('banned', banned.length === 1 ? `${banned[0]} is banned` : `${banned.length} banned cards: ${banned.join(', ')}`, banned)

  // Pending cards (irregular and Event-Set ones, commanders included) wait for an admin before they may be played.
  const pending: string[] = []
  for (const card of [...playing, ...commanders.map((name) => ({ name }))]) {
    const data = cardData.get(cardNameKey(card.name))
    if (!data || !isIrregularCard(data)) continue
    pending.push(card.name)
    faultyCards.set(cardNameKey(card.name), 'Pending: waiting for an admin to confirm it')
  }
  if (pending.length) flag('pending', `${pending.length} pending card${pending.length === 1 ? '' : 's'} waiting for an admin's confirmation`, pending)

  // Game changers (the commander included) and combos: as many as the deck has slots.
  const slotUse = deckSlotUse(deck, cardData)
  if (slotUse.used > slots) {
    flag('slots', `${slotUse.used} game changers / combos, ${slots} slot${slots === 1 ? '' : 's'}: ${slotUse.taken.join(', ')}`)
  }

  // Size: 100 cards with the commanders, so 98 beside a pair.
  const mainCount = playing.reduce((sum, card) => sum + deckCardQuantity(card), 0)
  const mainSize = commanderDeckMainSize(activeCommanders.length)
  if (mainCount < mainSize) flag('size', `${mainCount} of ${mainSize} cards`)
  else if (mainCount > mainSize) flag('size', `${mainCount} cards, ${mainSize} allowed`)

  return {
    valid: problems.length === 0,
    issues: problems.map((problem) => problem.text),
    problems,
    slots: { used: slotUse.used, allowed: slots, taken: slotUse.slots },
    mainCount,
    mainSize,
    commanders,
    faultyCards,
    complete,
  }
}

// ── Trades ───────────────────────────────────────────────────────────────────

export type TradeStatus = 'open' | 'closed'

export interface TradeCard {
  name: string
  printing?: CardPrinting
  /** A foil copy: the giver's foil copy goes first (see moveCards). */
  foil?: boolean
}

/** How a closed trade ended. Older closed trades have none. */
export type TradeOutcome = 'completed' | 'cancelled'

export interface TradeComment {
  id: string
  author: string
  text: string
  createdAt?: string
}

/** Longest trade comment, in characters. */
export const TRADE_COMMENT_MAX_LENGTH = 1000

/**
 * A trade between two players. The requester opened it by asking the owner for
 * a card; after that, each of them can pick cards from the other's cardpool.
 */
export interface TradeRecord {
  id: string
  requester: string
  owner: string
  /** Cards the owner gives the requester. */
  requestedCards: TradeCard[]
  /** Cards the requester gives the owner. */
  offeredCards: TradeCard[]
  /** L-Points the owner gives the requester (0: none). */
  requestedPoints: number
  /** L-Points the requester gives the owner (0: none). */
  offeredPoints: number
  status: TradeStatus
  outcome?: TradeOutcome
  /** Who cancelled, for a cancelled trade. */
  closedBy?: string
  closedAt?: string
  requesterConfirmed: boolean
  ownerConfirmed: boolean
  /** Goes up whenever the cards or L-Points change; a confirmation names the revision it agrees to. */
  revision: number
  comments: TradeComment[]
  /** Cards were handed over in person and scanned (Paper Trade Cards). */
  paper?: boolean
  /**
   * Whether the requester / owner handed over or sent the cards they give (completed online
   * trades). false: still to do. Missing: nothing to hand over, or not tracked.
   */
  requesterExchanged?: boolean
  ownerExchanged?: boolean
  /**
   * Opened empty, and nothing happened in it yet: only its requester sees it, the other
   * player has not heard of it. Closed again like this, it is deleted.
   */
  unannounced?: boolean
  /** Seeded test data. */
  demo?: boolean
  createdAt?: string
  updatedAt?: string
}

/** What a trade done in person is called: a Paper Trade once both players gave something, one way until then. */
export function paperTradeLabel(trade: Pick<TradeRecord, 'paper' | 'requestedCards' | 'offeredCards' | 'requestedPoints' | 'offeredPoints'>) {
  if (!trade.paper) return ''
  const bothGave = (trade.requestedCards.length || trade.requestedPoints) && (trade.offeredCards.length || trade.offeredPoints)
  return bothGave ? 'Paper Trade' : 'Paper, one way'
}

/**
 * Whether `giver` handed over the cards they give in a trade: true, false (still to do),
 * or undefined when there is nothing to track. `isRequester` says which side they are on.
 */
export function cardsExchanged(trade: Pick<TradeRecord, 'requesterExchanged' | 'ownerExchanged'>, isRequester: boolean) {
  return isRequester ? trade.requesterExchanged : trade.ownerExchanged
}

/** A deck a traded card leaves: its key name, what it is called on screen, and its commander (for its art). */
export interface ImpactDeck {
  deck: string
  label: string
  commander: string
}

/** A card whose last copy goes in a trade, with the decks holding it. */
export interface DeckImpactCard {
  name: string
  decks: string[]
  deckInfo?: ImpactDeck[]
}

/** Cards one player handed the other in person, still without the other half of the trade. */
export interface PaperHalf {
  giver: string
  cards: TradeCard[]
}

/** Splits comment text into plain text and [Card Name] references. */
export function splitCardReferences(text: string): Array<{ text: string, card?: string }> {
  const parts: Array<{ text: string, card?: string }> = []
  const pattern = /\[([^[\]\n]{1,150})\]/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    const name = match[1]!.trim()
    if (!name) continue
    if (match.index > last) parts.push({ text: text.slice(last, match.index) })
    parts.push({ text: name, card: name })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}

/** An entry of the card context menu. */
/** A player who owns a card, as listed in the all-players Cardpool. */
export interface CardOwnerRow {
  key: string
  name: string
  color: string
  /** Copies, and where they are: "2× · in a deck". */
  note: string
}

export interface CardMenuItem {
  key: string
  label: string
  icon: string
  /** A small picture shown in place of the icon. */
  image?: string
  hint?: string
  disabled?: boolean
  /** Shown with a check: the action already happened (e.g. "Requested"). */
  done?: boolean
  /** Shown in red: the action takes something away. */
  danger?: boolean
}

// ── Export ───────────────────────────────────────────────────────────────────

function csvField(value: string | number | undefined) {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Comma separated rows under a header line, as Moxfield and Archidekt import them. */
export function toCsv(header: string[], rows: Array<Array<string | number | undefined>>) {
  return [header, ...rows].map((row) => row.map(csvField).join(',')).join('\r\n') + '\r\n'
}

/** "Kess, Dissident Mage" → "kess-dissident-mage", for file names. */
export function fileSlug(value: string) {
  return value.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').toLowerCase() || 'export'
}

// ── List view ────────────────────────────────────────────────────────────────

export interface CardListRow {
  entry: CardpoolEntry
  /** Copies shown; defaults to the entry's quantity. */
  quantity?: number
  decor?: CardTileDecor
}

export interface CardListGroup {
  name: string
  rows: CardListRow[]
}

/** Type groups for a list of cardpool cards (no Commander group: that is a deck's). */
export function groupEntriesByType(entries: CardpoolEntry[], decorate?: (entry: CardpoolEntry) => CardTileDecor): CardListGroup[] {
  const byGroup = new Map<string, CardListRow[]>()
  for (const entry of entries) {
    const group = typeGroupForCard(entry.typeLine, false)
    const rows = byGroup.get(group) ?? []
    rows.push({ entry, ...(decorate ? { decor: decorate(entry) } : {}) })
    byGroup.set(group, rows)
  }
  return CARD_TYPE_GROUPS.filter((name) => name !== 'Commander').map((name) => ({ name, rows: byGroup.get(name) ?? [] }))
}
