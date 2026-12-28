import { fetchArchidektDeck } from './archidekt'
import { normalizePrinting } from './cardpoolCards'
import { extractArchidektDeckId } from '~/utils/archidekt'
import type { CardPrinting } from '~/utils/cardpool'

// Card lists to import into a cardpool (and a deck): an Archidekt or Moxfield
// deck link, or a pasted list ("1 Sol Ring (CMR) 472", or comma separated rows).

export type ImportBoard = 'commander' | 'main' | 'side' | 'maybe'

export interface ImportListCard {
  name: string
  quantity: number
  board: ImportBoard
  printing?: CardPrinting
}

export interface ImportedList {
  source: 'archidekt' | 'moxfield' | 'text'
  name?: string
  cards: ImportListCard[]
}

const MAX_IMPORT_CARDS = 2000

function boardFromCategories(categories: string[]): ImportBoard {
  if (categories.some((category) => /^commander$/i.test(category))) return 'commander'
  if (categories.some((category) => /maybe/i.test(category))) return 'maybe'
  if (categories.some((category) => /sideboard/i.test(category))) return 'side'
  return 'main'
}

// ── Moxfield ─────────────────────────────────────────────────────────────────

export function extractMoxfieldDeckId(url: string) {
  try {
    const parsed = new URL(url.trim())
    if (!/(^|\.)moxfield\.com$/i.test(parsed.hostname)) return null
    const segments = parsed.pathname.split('/').filter(Boolean)
    const index = segments.findIndex((segment) => segment.toLowerCase() === 'decks')
    const id = index === -1 ? undefined : segments[index + 1]
    return id && /^[\w-]{4,64}$/.test(id) ? id : null
  } catch {
    return null
  }
}

const MOXFIELD_BOARDS: Record<string, ImportBoard> = {
  commanders: 'commander',
  companions: 'main',
  mainboard: 'main',
  sideboard: 'side',
  maybeboard: 'maybe',
}

function moxfieldCards(board: unknown, target: ImportBoard): ImportListCard[] {
  // v3: { cards: { id: entry } }; v2: { name: entry }
  const source = board && typeof board === 'object' && 'cards' in board ? (board as { cards: unknown }).cards : board
  if (!source || typeof source !== 'object') return []
  return Object.values(source as Record<string, any>).flatMap((entry) => {
    const name = String(entry?.card?.name ?? '').trim()
    if (!name) return []
    const quantity = Math.max(1, Math.floor(Number(entry?.quantity ?? 1)) || 1)
    const printing = normalizePrinting({
      set: entry?.card?.set,
      id: entry?.card?.scryfall_id,
      collectorNumber: entry?.card?.cn,
    })
    return [{ name, quantity, board: target, ...(printing ? { printing } : {}) }]
  })
}

async function fetchMoxfieldDeck(deckId: string): Promise<ImportedList> {
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'Mozilla/5.0 (compatible; CommanderLeague/2027)',
  }
  let deck: any = null
  for (const url of [
    `https://api2.moxfield.com/v3/decks/all/${encodeURIComponent(deckId)}`,
    `https://api2.moxfield.com/v2/decks/all/${encodeURIComponent(deckId)}`,
  ]) {
    deck = await $fetch<any>(url, { headers, retry: 0, timeout: 15_000 }).catch(() => null)
    if (deck) break
  }
  if (!deck) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Moxfield did not answer. On Moxfield use Export → Copy as plain text, and paste the list here instead.',
    })
  }
  const boards = deck.boards ?? deck
  const cards = Object.entries(MOXFIELD_BOARDS).flatMap(([key, board]) => moxfieldCards(boards?.[key], board))
  return { source: 'moxfield', name: typeof deck.name === 'string' ? deck.name : undefined, cards }
}

// ── Pasted text ──────────────────────────────────────────────────────────────

const SECTION_HEADERS: Array<[RegExp, ImportBoard]> = [
  [/^(?:\/\/\s*)?commanders?:?$/i, 'commander'],
  [/^(?:\/\/\s*)?(?:deck|main(?:board)?|mainboard|companion):?$/i, 'main'],
  [/^(?:\/\/\s*)?side(?:board)?:?$/i, 'side'],
  [/^(?:\/\/\s*)?maybe(?:board)?:?$/i, 'maybe'],
]

function splitCsvLine(line: string) {
  const fields: string[] = []
  let current = ''
  let quoted = false
  for (let index = 0; index < line.length; index++) {
    const char = line[index]!
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') { current += '"'; index++ }
      else if (char === '"') quoted = false
      else current += char
    } else if (char === '"') quoted = true
    else if (char === ',') { fields.push(current); current = '' }
    else current += char
  }
  fields.push(current)
  return fields.map((field) => field.trim())
}

/** Comma separated rows with a header naming at least a "Name" column (our own export, Moxfield's CSV …). */
function parseCsv(lines: string[]): ImportListCard[] | null {
  const header = splitCsvLine(lines[0] ?? '').map((field) => field.toLowerCase())
  const nameIndex = header.findIndex((field) => field === 'name' || field === 'card name')
  if (nameIndex === -1) return null
  const countIndex = header.findIndex((field) => ['count', 'quantity', 'qty', 'amount'].includes(field))
  const setIndex = header.findIndex((field) => ['edition', 'set', 'set code', 'setcode'].includes(field))
  const numberIndex = header.findIndex((field) => ['collector number', 'collector_number', 'number', 'cn'].includes(field))
  const groupIndex = header.findIndex((field) => ['group', 'category', 'board'].includes(field))
  return lines.slice(1).flatMap((line) => {
    const fields = splitCsvLine(line)
    const name = fields[nameIndex] ?? ''
    if (!name) return []
    const group = (fields[groupIndex] ?? '').toLowerCase()
    const board: ImportBoard = group === 'commander' ? 'commander' : /maybe/.test(group) ? 'maybe' : /side/.test(group) ? 'side' : 'main'
    const printing = normalizePrinting({ set: fields[setIndex], collectorNumber: fields[numberIndex] })
    return [{
      name,
      quantity: Math.max(1, Math.floor(Number(fields[countIndex] ?? 1)) || 1),
      board,
      ...(printing ? { printing } : {}),
    }]
  })
}

/** "1 Sol Ring", "1x Sol Ring (CMR) 472 *F* [Ramp]", "Sol Ring", section headers like "Commander". */
export function parseCardList(text: string): ImportListCard[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const csv = lines.length > 1 && lines[0]!.includes(',') ? parseCsv(lines) : null
  if (csv) return csv

  let board: ImportBoard = 'main'
  const cards: ImportListCard[] = []
  for (const raw of lines) {
    const section = SECTION_HEADERS.find(([pattern]) => pattern.test(raw))
    if (section) {
      board = section[1]
      continue
    }
    if (raw.startsWith('//') || raw.startsWith('#')) continue
    // Tags and markers after the name: [Category], ^Tag^, *F* (foil), *E* …
    const line = raw
      .replace(/\s+\^[^^]*\^/g, '')
      .replace(/\s+\[[^\]]*\]/g, '')
      .replace(/\s+\*[A-Za-z]+\*/g, '')
      .trim()
    const match = /^(?:(\d+)\s*x?\s+)?(.+?)(?:\s+\(([A-Za-z0-9]{2,8})\)(?:\s+(\S+))?)?$/.exec(line)
    const name = match?.[2]?.trim()
    if (!match || !name) continue
    const printing = normalizePrinting({ set: match[3], collectorNumber: match[4] })
    cards.push({
      name,
      quantity: Math.max(1, Math.floor(Number(match[1] ?? 1)) || 1),
      board,
      ...(printing ? { printing } : {}),
    })
  }
  return cards
}

// ── Any source ───────────────────────────────────────────────────────────────

export async function loadImportList(input: string): Promise<ImportedList> {
  const value = input.trim()
  if (!value) throw createError({ statusCode: 400, statusMessage: 'Paste a deck link or a card list' })

  let list: ImportedList
  const archidektId = /^https?:\/\//i.test(value) ? extractArchidektDeckId(value) : null
  const moxfieldId = /^https?:\/\//i.test(value) ? extractMoxfieldDeckId(value) : null
  if (archidektId) {
    const deck = await fetchArchidektDeck(archidektId).catch((error: any) => {
      throw createError({ statusCode: error?.response?.status ?? 502, statusMessage: 'Could not load this deck from Archidekt' })
    })
    list = {
      source: 'archidekt',
      name: deck.name,
      cards: deck.cards.map((card) => ({
        name: card.name,
        quantity: card.quantity,
        board: boardFromCategories(card.categories),
        ...(card.printing ? { printing: card.printing } : {}),
      })),
    }
  } else if (moxfieldId) {
    list = await fetchMoxfieldDeck(moxfieldId)
  } else if (/^https?:\/\//i.test(value)) {
    throw createError({ statusCode: 400, statusMessage: 'Only Archidekt and Moxfield deck links can be imported' })
  } else {
    list = { source: 'text', cards: parseCardList(value) }
  }

  if (!list.cards.length) throw createError({ statusCode: 400, statusMessage: 'No cards found to import' })
  if (list.cards.length > MAX_IMPORT_CARDS) {
    throw createError({ statusCode: 400, statusMessage: `At most ${MAX_IMPORT_CARDS} different cards can be imported at once` })
  }
  return list
}
