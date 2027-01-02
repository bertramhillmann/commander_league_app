const COLLECTION_CHUNK_SIZE = 75
// Lookup requests running side by side (a large cardpool needs a dozen of them).
const LOOKUP_CONCURRENCY = 4
const CARD_STORAGE_KEY = 'scryfall-card-cache:v3'
const LEGACY_CARD_STORAGE_KEYS = ['scryfall-card-cache:v2']
const SET_STORAGE_KEY = 'scryfall-set-cache:v2'
const LEGACY_SET_STORAGE_KEYS = ['scryfall-set-cache:v1']

// Persisted caches are written in one batch shortly after the last change instead
// of re-serializing the whole cache after every fetched card.
const PERSIST_DELAY_MS = 1500
// Keeps localStorage well below its ~5 MB quota; the oldest entries are dropped first.
const MAX_PERSISTED_CARDS = 3000
// Cards Scryfall definitively reported as unknown are not asked for again for a while.
const NOT_FOUND_TTL_MS = 12 * 60 * 60 * 1000
const CARD_TTL_MS = 24 * 60 * 60 * 1000

export interface ScryfallCard {
  id: string
  name: string
  cmc?: number
  mana_cost?: string
  image_uris?: {
    small: string
    normal: string
    large: string
    png: string
    art_crop: string
    border_crop: string
  }
  // Double-faced cards store images per face.
  card_faces?: {
    name: string
    image_uris?: ScryfallCard['image_uris']
    // Kept by the card catalog for cards cached since devotion was counted (server/utils/scryfallCatalog).
    mana_cost?: string
  }[]
  type_line: string
  oracle_text?: string
  // A planeswalker's starting loyalty ("4", "X"); '' once looked up for a card without one.
  loyalty?: string
  // Printed power of the front face ("5", "*"), kept by the card catalog (server/utils/scryfallCatalog).
  power?: string
  toughness?: string
  // The card catalog keeps only the tokens a card makes: { id, name }.
  all_parts?: Array<{ id: string, name: string }>
  colors?: string[]
  color_identity: string[]
  set: string
  set_name: string
  rarity: string
  scryfall_uri: string
}

interface FetchCardsByNameOptions {
  onProgress?: (loaded: number, total: number) => void
  setCode?: string
}

export interface ScryfallCardIdentifier {
  name: string
  setCode?: string
  id?: string
}

export interface ScryfallSet {
  code: string
  name: string
  scryfall_uri: string
  search_uri?: string
  icon_svg_uri?: string
}

/** Persisted marker for a card Scryfall reported as not found. */
interface NotFoundEntry {
  notFoundAt: number
}

type CardCacheEntry = (ScryfallCard & { cachedAt?: number }) | NotFoundEntry

/** The outcome of a lookup: `definitive` is false for network / rate-limit failures. */
interface CardLookup {
  card: ScryfallCard | null
  definitive: boolean
}

// Module-level cache persists for the lifetime of the page.
const cache = new Map<string, CardCacheEntry>()
// Exact printings by Scryfall id, kept for this visit only: a cardpool can have
// more of them than localStorage holds.
const printingCache = new Map<string, ScryfallCard & { cachedAt: number }>()
const setCache = new Map<string, ScryfallSet | null>()
const pendingCardRequests = new Map<string, Promise<ScryfallCard | null>>()
const pendingSetRequests = new Map<string, Promise<ScryfallSet | null>>()
let browserCacheHydrated = false

function normalizeCardName(name: string) {
  return name.trim().toLowerCase()
}

function normalizeSetCode(code: string) {
  return code.trim().toLowerCase()
}

function getCardCacheKey(name: string, setCode?: string) {
  const normalizedName = normalizeCardName(name)
  const normalizedSetCode = normalizeSetCode(setCode ?? '')
  return normalizedSetCode ? `${normalizedSetCode}::${normalizedName}` : normalizedName
}

/**
 * Keeps only the fields this app reads. Full Scryfall objects (prices, legalities,
 * related URIs, ...) are several KB each and quickly filled the localStorage quota,
 * after which nothing new could be cached at all.
 */
function toCachedCard(card: ScryfallCard): ScryfallCard {
  return {
    id: card.id,
    name: card.name,
    cmc: card.cmc,
    mana_cost: card.mana_cost,
    image_uris: card.image_uris,
    card_faces: card.card_faces?.map((face) => ({ name: face.name, image_uris: face.image_uris })),
    type_line: card.type_line,
    oracle_text: card.oracle_text,
    colors: card.colors,
    color_identity: card.color_identity,
    set: card.set,
    set_name: card.set_name,
    rarity: card.rarity,
    scryfall_uri: card.scryfall_uri,
  }
}

function toCachedSet(set: ScryfallSet): ScryfallSet {
  return {
    code: set.code,
    name: set.name,
    scryfall_uri: set.scryfall_uri,
    search_uri: set.search_uri,
    icon_svg_uri: set.icon_svg_uri,
  }
}

function isNotFoundEntry(entry: CardCacheEntry | undefined): entry is NotFoundEntry {
  return Boolean(entry && 'notFoundAt' in entry)
}

function readStorage(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function removeStorage(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // Storage may be unavailable (private mode, blocked site data).
  }
}

function loadBrowserCache() {
  if (browserCacheHydrated || !import.meta.client) return

  browserCacheHydrated = true
  let migrated = false

  try {
    const storedCards = readStorage(CARD_STORAGE_KEY)
    if (storedCards) {
      const parsedCards = JSON.parse(storedCards) as Record<string, CardCacheEntry>
      for (const [key, entry] of Object.entries(parsedCards)) {
        if (entry) cache.set(key, entry)
      }
    } else {
      // One-time migration: keep previously cached cards, slimmed down.
      for (const legacyKey of LEGACY_CARD_STORAGE_KEYS) {
        const legacyCards = readStorage(legacyKey)
        if (!legacyCards) continue
        const parsedCards = JSON.parse(legacyCards) as Record<string, ScryfallCard | null>
        for (const [key, card] of Object.entries(parsedCards)) {
          if (card) cache.set(key, toCachedCard(card))
        }
        migrated = true
      }
    }
  } catch {
    cache.clear()
    removeStorage(CARD_STORAGE_KEY)
  }
  for (const legacyKey of LEGACY_CARD_STORAGE_KEYS) removeStorage(legacyKey)

  try {
    const storedSets = readStorage(SET_STORAGE_KEY)
    if (storedSets) {
      const parsedSets = JSON.parse(storedSets) as Record<string, ScryfallSet | null>
      for (const [code, set] of Object.entries(parsedSets)) {
        setCache.set(code, set)
      }
    } else {
      for (const legacyKey of LEGACY_SET_STORAGE_KEYS) {
        const legacySets = readStorage(legacyKey)
        if (!legacySets) continue
        // Legacy entries cached `null` after any failure (including network errors),
        // so only real sets are carried over.
        const parsedSets = JSON.parse(legacySets) as Record<string, ScryfallSet | null>
        for (const [code, set] of Object.entries(parsedSets)) {
          if (set) setCache.set(code, toCachedSet(set))
        }
        migrated = true
      }
    }
  } catch {
    setCache.clear()
    removeStorage(SET_STORAGE_KEY)
  }
  for (const legacyKey of LEGACY_SET_STORAGE_KEYS) removeStorage(legacyKey)

  if (migrated) schedulePersist()
}

let persistTimer: ReturnType<typeof setTimeout> | null = null
let persistListenerRegistered = false

function schedulePersist() {
  if (!import.meta.client) return

  if (!persistListenerRegistered) {
    persistListenerRegistered = true
    // Don't lose a pending batch when the tab is closed or hidden.
    window.addEventListener('pagehide', flushPersist)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushPersist()
    })
  }

  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(flushPersist, PERSIST_DELAY_MS)
}

function flushPersist() {
  if (persistTimer) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  persistCardCache()
  persistSetCache()
}

function persistCardCache() {
  const now = Date.now()
  // Map order is insertion order, so the newest entries are kept.
  const entries = [...cache.entries()]
    .filter(([, entry]) => isNotFoundEntry(entry)
      ? now - entry.notFoundAt < NOT_FOUND_TTL_MS
      : Boolean(entry.cachedAt && now - entry.cachedAt < CARD_TTL_MS))
    .slice(-MAX_PERSISTED_CARDS)

  try {
    localStorage.setItem(CARD_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    // Quota exceeded: keep the newer half and try once more.
    try {
      localStorage.setItem(CARD_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries.slice(-Math.floor(entries.length / 2)))))
    } catch {
      // Continue with the in-memory cache only.
    }
  }
}

function persistSetCache() {
  try {
    localStorage.setItem(SET_STORAGE_KEY, JSON.stringify(Object.fromEntries(setCache.entries())))
  } catch {
    // Ignore storage quota issues and continue with the in-memory cache.
  }
}

function setCardCache(cacheKey: string, lookup: CardLookup) {
  loadBrowserCache()
  // Re-inserting moves the entry to the end, so eviction drops the least recently fetched.
  cache.delete(cacheKey)
  if (lookup.card) {
    cache.set(cacheKey, { ...toCachedCard(lookup.card), cachedAt: Date.now() })
  } else if (lookup.definitive) {
    cache.set(cacheKey, { notFoundAt: Date.now() })
  } else {
    // Transient failure (network, rate limit): retry on the next request.
    return
  }
  schedulePersist()
}

/**
 * `undefined` = unknown (needs a request), `null` = known to not exist.
 */
function getCachedCardBySet(name: string, setCode?: string): ScryfallCard | null | undefined {
  loadBrowserCache()
  const key = getCardCacheKey(name, setCode)
  const entry = cache.get(key)
  if (!entry) return undefined
  if (isNotFoundEntry(entry)) {
    if (Date.now() - entry.notFoundAt < NOT_FOUND_TTL_MS) return null
    cache.delete(key)
    return undefined
  }
  if (!entry.cachedAt || Date.now() - entry.cachedAt >= CARD_TTL_MS) {
    cache.delete(key)
    return undefined
  }
  return entry
}

/** `undefined` = needs a request; printings not found are always asked for again. */
function getCachedPrinting(id: string): ScryfallCard | undefined {
  const entry = printingCache.get(id.toLowerCase())
  return entry && Date.now() - entry.cachedAt < CARD_TTL_MS ? entry : undefined
}

function setSetCacheEntry(code: string, set: ScryfallSet | null) {
  loadBrowserCache()
  setCache.set(normalizeSetCode(code), set ? toCachedSet(set) : null)
  schedulePersist()
}

function getCachedSet(code: string) {
  loadBrowserCache()
  return setCache.get(normalizeSetCode(code))
}

function chunk<T>(items: T[], size: number) {
  const chunks: T[][] = []

  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }

  return chunks
}

export async function fetchCardByName(name: string, setCode?: string): Promise<ScryfallCard | null> {
  const cacheKey = getCardCacheKey(name, setCode)
  const cachedCard = getCachedCardBySet(name, setCode)
  if (cachedCard !== undefined) return cachedCard
  const existing = pendingCardRequests.get(cacheKey)
  if (existing) return existing

  const request = fetchCardsByIdentifiers([{ name, setCode }], { wait: true })
    .then(results => results.get(cacheKey) ?? null)
    .finally(() => pendingCardRequests.delete(cacheKey))
  pendingCardRequests.set(cacheKey, request)
  return request
}

/** The key fetchCardsByIdentifiers files a result under. */
export function cardIdentifierKey(item: ScryfallCardIdentifier) {
  return item.id ? 'id:' + item.id.toLowerCase() : getCardCacheKey(item.name, item.setCode)
}

export async function fetchCardsByIdentifiers(
  identifiers: ScryfallCardIdentifier[],
  options: Pick<FetchCardsByNameOptions, 'onProgress'> & { wait?: boolean } = {},
): Promise<Map<string, ScryfallCard | null>> {
  const keyFor = cardIdentifierKey
  const unique = [...new Map(identifiers.filter(item => item.name.trim() || item.id)
    .map(item => [keyFor(item), item])).values()]
  const results = new Map<string, ScryfallCard | null>()
  const uncached = unique.filter(item => {
    const card = item.id ? getCachedPrinting(item.id) : getCachedCardBySet(item.name, item.setCode)
    if (card === undefined) return true
    results.set(keyFor(item), card)
    return false
  })
  options.onProgress?.(results.size, unique.length)

  const loadBatch = async (batch: ScryfallCardIdentifier[]) => {
    try {
      const response = await $fetch<{ cards: (ScryfallCard | null)[], pending: boolean[] }>('/api/card-catalog/lookup', {
        method: 'POST',
        body: { identifiers: batch, wait: options.wait === true },
        // Nitro and ofetch should not retry interactive lookup requests.
        retry: 0,
      })
      batch.forEach((item, index) => {
        const card = response.cards[index]
        if (!item.id) setCardCache(keyFor(item), { card, definitive: !response.pending[index] })
        else if (card) printingCache.set(item.id.toLowerCase(), { ...toCachedCard(card), cachedAt: Date.now() })
        results.set(keyFor(item), card)
      })
    } catch {
      for (const item of batch) results.set(keyFor(item), null)
    }
    options.onProgress?.(results.size, unique.length)
  }
  const queue = chunk(uncached, COLLECTION_CHUNK_SIZE)
  await Promise.all(Array.from({ length: Math.min(LOOKUP_CONCURRENCY, queue.length) }, async () => {
    for (let batch = queue.shift(); batch; batch = queue.shift()) await loadBatch(batch)
  }))
  return results
}

export async function fetchCardsByName(
  names: string[],
  options: FetchCardsByNameOptions = {},
): Promise<Map<string, ScryfallCard | null>> {
  const uniqueNames = [...new Set(names.map((name) => name.trim()).filter(Boolean))]
  const identifierResults = await fetchCardsByIdentifiers(
    uniqueNames.map((name) => ({ name, setCode: options.setCode })),
    { onProgress: options.onProgress },
  )
  const results = new Map<string, ScryfallCard | null>()

  for (const name of uniqueNames) {
    results.set(name, identifierResults.get(getCardCacheKey(name, options.setCode)) ?? null)
  }

  return results
}

export async function fetchCardPrintingsByName(name: string, options: { throwOnError?: boolean } = {}): Promise<ScryfallCard[]> {
  if (!normalizeCardName(name)) return []
  const request = $fetch<ScryfallCard[]>('/api/card-catalog/printings', { query: { name }, retry: 0 })
  return options.throwOnError ? await request : await request.catch(() => [])
}

let allSetsRequest: Promise<Map<string, ScryfallSet> | null> | null = null

/** Read the shared set catalog in one request for views that need many set codes. */
function loadAllSets() {
  allSetsRequest ??= $fetch<ScryfallSet[]>('/api/card-catalog/sets', { retry: 0 })
    .then((sets) => {
      if (!sets.length) {
        allSetsRequest = null
        return null
      }
      return new Map(sets.map(set => [normalizeSetCode(set.code), toCachedSet(set)]))
    })
    .catch(() => {
      allSetsRequest = null
      return null
    })
  return allSetsRequest
}

/**
 * Fetch a Scryfall set by code.
 * Returns null when the set is not found.
 */
export async function fetchSetByCode(code: string): Promise<ScryfallSet | null> {
  const normalizedCode = normalizeSetCode(code)

  if (!normalizedCode) return null
  const cachedSet = getCachedSet(code)
  if (cachedSet !== undefined) return cachedSet

  const existingRequest = pendingSetRequests.get(normalizedCode)
  if (existingRequest) return existingRequest

  const request = loadAllSets()
    .then((allSets) => {
      if (!allSets) return null
      const set = allSets.get(normalizedCode) ?? null
      setSetCacheEntry(normalizedCode, set)
      return set
    })
    .finally(() => {
      pendingSetRequests.delete(normalizedCode)
    })

  pendingSetRequests.set(normalizedCode, request)
  return request
}

/**
 * Returns the best available image URI for a card.
 * Falls back to the front face for double-faced cards.
 */
export function getCardImageUrl(card: ScryfallCard, size: keyof NonNullable<ScryfallCard['image_uris']> = 'normal'): string | null {
  if (card.image_uris) return card.image_uris[size]
  if (card.card_faces?.[0]?.image_uris) return card.card_faces[0].image_uris[size]
  return null
}
