import { readStored, writeStored } from './storage'

// The card names the scanner matches what it reads against: every English card
// name, kept on the device (IndexedDB) so recognising a card needs no request.
// OCR output is never exact: a few wrong letters, mana symbols read as letters
// after the name, a border line read as a letter before it. The matcher finds the
// name that fits best and says how sure it is.

interface StoredNames {
  updatedAt: string
  savedAt: number
  names: string[]
}

export interface NameMatch {
  /** The full card name, as Scryfall writes it ("Delver of Secrets // Insectile Aberration"). */
  name: string
  /** Edit cost per letter of the name: 0 is a perfect read, 0.2 about one letter in five wrong. */
  cost: number
  /** Cost of the best other card: a small gap means two names fit about equally well. */
  runnerUpCost: number
}

export interface NameIndex {
  size: number
  match(text: string): NameMatch | null
}

interface StoredSet {
  code: string
  name: string
  savedAt: number
  names: string[]
}

/** The cards of the set the player is scanning (see loadSetNames): an index of their own, and the names for lookup. */
export interface SetIndex {
  code: string
  name: string
  index: NameIndex
  names: Set<string>
}

export interface TitleMatch extends NameMatch {
  /** The name is a card of the set the player is scanning. */
  inSet: boolean
}

const CACHE_KEY = 'card-names'
const MAX_AGE = 3 * 86_400_000
/** Candidates the trigram filter passes on to the exact comparison. */
const CANDIDATES = 40
/** Cost of each character the OCR read before the name (a border line, a stray mark). */
const LEADING_JUNK = 0.5
/** Cost of each character after the name: the mana cost, read as letters. */
const TRAILING_JUNK = 0.15

/** Letters only, lowercase, accents dropped: the OCR is unreliable on everything else. */
export function matchKey(text: string) {
  return text
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z]/g, '')
}

function trigrams(key: string) {
  // Anchored at the start: a title always starts at the left edge, junk comes after.
  const padded = '^' + key
  const result = new Set<string>()
  for (let index = 0; index + 3 <= padded.length; index++) result.add(padded.slice(index, index + 3))
  if (padded.length < 3) result.add(padded)
  return result
}

/**
 * Edit distance between a name and the text read, where the text may carry junk
 * before (costly) and after (cheap) the name.
 */
function alignCost(name: string, text: string) {
  const width = text.length + 1
  let previous = new Float32Array(width)
  let current = new Float32Array(width)
  for (let column = 0; column < width; column++) previous[column] = column * LEADING_JUNK
  for (let row = 1; row <= name.length; row++) {
    current[0] = row
    const letter = name.charCodeAt(row - 1)
    for (let column = 1; column < width; column++) {
      const substitute = previous[column - 1]! + (letter === text.charCodeAt(column - 1) ? 0 : 1)
      current[column] = Math.min(substitute, previous[column]! + 1, current[column - 1]! + 1)
    }
    ;[previous, current] = [current, previous]
  }
  let best = Infinity
  for (let column = 0; column < width; column++) {
    best = Math.min(best, previous[column]! + (text.length - column) * TRAILING_JUNK)
  }
  return best
}

export function createNameIndex(names: string[]): NameIndex {
  // Each readable name belongs to one card. Split, adventure and double-faced cards
  // are found by each face's name, since that is what the card's title shows. A face
  // that is also a card of its own ("Sol Ring // Sol Ring", a reversible Secret Lair
  // card, or "Emeritus of Truce // Swords to Plowshares") stays that card.
  const ownerByKey = new Map<string, { name: string, standalone: boolean }>()
  for (const name of names) {
    // Alchemy rebalanced cards ("A-Name") are digital only.
    if (/^A-/.test(name)) continue
    const faces = name.includes(' // ') ? [name, ...name.split(' // ')] : [name]
    for (const face of new Set(faces)) {
      const key = matchKey(face)
      if (key.length < 2) continue
      const standalone = face === name
      const known = ownerByKey.get(key)
      if (!known || (standalone && !known.standalone)) ownerByKey.set(key, { name, standalone })
    }
  }
  const keys = [...ownerByKey.keys()]
  const owners = [...ownerByKey.values()].map((owner) => owner.name)

  const postings = new Map<string, number[]>()
  const trigramCounts = new Uint16Array(keys.length)
  keys.forEach((key, index) => {
    const grams = trigrams(key)
    trigramCounts[index] = grams.size
    for (const gram of grams) {
      const list = postings.get(gram)
      if (list) list.push(index)
      else postings.set(gram, [index])
    }
  })

  function match(text: string): NameMatch | null {
    const key = matchKey(text)
    if (key.length < 3) return null
    const grams = trigrams(key)

    const shared = new Map<number, number>()
    for (const gram of grams) {
      for (const index of postings.get(gram) ?? []) shared.set(index, (shared.get(index) ?? 0) + 1)
    }
    if (!shared.size) return null

    const candidates = [...shared]
      .map(([index, count]) => [index, (2 * count) / (trigramCounts[index]! + Math.min(grams.size, trigramCounts[index]!))] as const)
      .sort((left, right) => right[1] - left[1])
      .slice(0, CANDIDATES)

    // Best cost per card (a double-faced card has several keys).
    const costs = new Map<string, number>()
    for (const [index] of candidates) {
      const cost = alignCost(keys[index]!, key) / keys[index]!.length
      const owner = owners[index]!
      if (cost < (costs.get(owner) ?? Infinity)) costs.set(owner, cost)
    }
    const ranked = [...costs].sort((left, right) => left[1] - right[1] || right[0].length - left[0].length)
    const [best, second] = ranked
    if (!best) return null
    return { name: best[0], cost: best[1], runnerUpCost: second?.[1] ?? Infinity }
  }

  return { size: keys.length, match }
}

/** Highest edit cost per letter to trust a match, and the lead it needs over the next card. */
const CONFIDENT_COST = 0.22
const CONFIDENT_MARGIN = 0.08

/**
 * Whether a match is clear enough to count as a reading of that card. A perfect
 * read wins even when a near name exists ("Lightning Bolt" next to "Lightning Blow").
 */
export function isConfident(match: NameMatch | null): match is NameMatch {
  if (!match) return false
  if (match.cost === 0) return match.runnerUpCost > 0
  return match.cost <= CONFIDENT_COST && match.runnerUpCost - match.cost >= CONFIDENT_MARGIN
}

/**
 * Matches a title against every name, and against the set's names when the player
 * named the set the cards come from: a title misread by a letter or two is still
 * found among a few hundred names where it drowns among thirty thousand. A clearer
 * match outside the set still wins (a card from elsewhere, in a draft).
 */
export function matchTitle(text: string, names: NameIndex, set: SetIndex | null): TitleMatch | null {
  const all = names.match(text)
  if (!set) return all && { ...all, inSet: false }
  const own = set.index.match(text)
  if (isConfident(own) && (!isConfident(all) || set.names.has(all.name) || own.cost <= all.cost)) return { ...own, inSet: true }
  return all && { ...all, inSet: set.names.has(all.name) }
}

let indexPromise: Promise<NameIndex> | null = null

/** The name index, from the device's copy (refreshed every few days) or the server. */
export function loadCardNames(): Promise<NameIndex> {
  indexPromise ??= (async () => {
    const cached = await readStored<StoredNames>(CACHE_KEY)
    let names = cached?.names
    if (!cached || Date.now() - cached.savedAt > MAX_AGE) {
      try {
        const fresh = await $fetch<{ updatedAt: string, names: string[] }>('/api/card-catalog/names')
        names = fresh.names
        void writeStored(CACHE_KEY, { updatedAt: fresh.updatedAt, savedAt: Date.now(), names: fresh.names } satisfies StoredNames)
      } catch (error) {
        // Offline or the server is down: an older list still recognises nearly every card.
        if (!names?.length) throw error
      }
    }
    return createNameIndex(names!)
  })().catch((error) => {
    indexPromise = null
    throw error
  })
  return indexPromise
}

/** The names of a set's cards, from the device's copy (refreshed every few days) or the server. */
export async function loadSetNames(code: string): Promise<SetIndex> {
  const key = `set-names:${code.toLowerCase()}`
  const cached = await readStored<StoredSet>(key)
  let list = cached
  if (!cached || Date.now() - cached.savedAt > MAX_AGE) {
    try {
      const fresh = await $fetch<{ code: string, name: string, names: string[] }>('/api/card-catalog/set-names', { query: { set: code } })
      list = { ...fresh, savedAt: Date.now() }
      void writeStored(key, list satisfies StoredSet)
    } catch (error) {
      if (!list?.names.length) throw error
    }
  }
  return { code: list!.code, name: list!.name, index: createNameIndex(list!.names), names: new Set(list!.names) }
}
