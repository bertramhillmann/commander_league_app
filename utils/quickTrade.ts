import { roundLoosterPoints } from './loosterPoints'

/**
 * Quick trades, written in the chat: "@trade: [Sol Ring], [Counterspell] vs. [Rhystic Study] [1000]".
 * Left of "vs." is what the writer gives, right of it what the other player gives; a number in
 * brackets is L-Points. Once the other player confirms, the trade is completed (server/utils/quickTrades).
 */

/** accepted: the trade went through (tradeId). withdrawn: by its writer. expired: nobody answered in time. */
export type QuickTradeStatus = 'open' | 'accepted' | 'declined' | 'withdrawn' | 'expired'

export interface QuickTradeSide {
  /** Card names, one entry per copy. */
  cards: string[]
  points: number
}

/** A quick trade as the chat shows it. */
export interface QuickTradeOffer {
  /** What its writer gives. */
  gives: QuickTradeSide
  /** What its writer gets from the other player. */
  gets: QuickTradeSide
  status: QuickTradeStatus
  /** The completed trade, once accepted. */
  tradeId?: string
}

export const QUICK_TRADE_EXAMPLE = '@trade: [Your card], [Your card] vs. [Their card] [1000]'

/** [1000] and [12.5] are L-Points, so are [1,000] and [1.000]. Null for anything else: a card's name. */
function parsePoints(reference: string): number | null {
  if (/^[1-9]\d{0,2}([.,]\d{3})+$/.test(reference)) return Number(reference.replace(/[.,]/g, ''))
  return /^\d+([.,]\d{1,2})?$/.test(reference) ? roundLoosterPoints(Number(reference.replace(',', '.'))) : null
}

function parseSide(text: string): QuickTradeSide | null {
  const references = [...text.matchAll(/\[([^[\]\n]{1,150})\]/g)].map((match) => match[1]!.trim())
  // Only commas and the like may stand between the brackets: anything else would be lost without a word.
  if (/[^\s,;+&]/.test(text.replace(/\[[^[\]\n]{1,150}\]/g, '')) || references.some((reference) => !reference)) return null
  const side: QuickTradeSide = { cards: [], points: 0 }
  for (const reference of references) {
    const points = parsePoints(reference)
    if (points === null) side.cards.push(reference)
    else side.points = roundLoosterPoints(side.points + points)
  }
  return side.cards.length || side.points > 0 ? side : null
}

/** Both sides of "vs": the one between the brackets, not one in a card's name. */
const SIDES = /^((?:\[[^[\]]*\]|[^[\]])*?)\bvs\b\.?((?:\[[^[\]]*\]|[^[\]])*)$/i

/** The two sides of a quick trade, or null when the text is not a complete one. */
export function parseQuickTrade(text: string): { gives: QuickTradeSide, gets: QuickTradeSide } | null {
  const body = /^\s*@trade\s*:(.*)$/is.exec(text)?.[1]
  if (body === undefined) return null
  const separator = SIDES.exec(body)
  const gives = separator && parseSide(separator[1]!)
  const gets = separator && parseSide(separator[2]!)
  return gives && gets ? { gives, gets } : null
}

export interface QuickTradeToken {
  /** What is typed after the "[" so far. */
  query: string
  /** From the "[" to the caret. */
  start: number
  end: number
  /** The writer's side, or (after "vs.") the other player's. */
  side: 'gives' | 'gets'
}

/** Starts like a quick trade: its brackets are filled in from the two cardpools. */
export const startsQuickTrade = (text: string) => /^\s*@trade\s*:/i.test(text)

/** Puts a card into the quick trade being written, or starts one. `caret`: where to go on writing. */
export function withQuickTradeCard(text: string, card: string, side: QuickTradeToken['side']): { text: string, caret: number } {
  const body = startsQuickTrade(text) ? text.replace(/^\s*@trade\s*:/i, '') : ''
  const sides = SIDES.exec(body)
  const tidy = (value: string) => value.trim().replace(/[,;+&\s]+$/, '')
  const parts = { gives: tidy(sides?.[1] ?? body), gets: tidy(sides?.[2] ?? '') }
  parts[side] = [parts[side], `[${card}]`].filter(Boolean).join(', ')
  const start = `@trade: ${parts.gives}`
  const whole = `${start} vs. ${parts.gets}`
  return { text: whole, caret: parts.gives ? whole.length : start.length }
}

/** The open "[…" of a quick trade the caret stands in, or null. */
export function quickTradeToken(text: string, caret: number): QuickTradeToken | null {
  if (!startsQuickTrade(text)) return null
  const before = text.slice(0, caret)
  const query = /\[([^[\]\n]{0,150})$/.exec(before)?.[1]
  if (query === undefined) return null
  const start = caret - query.length - 1
  const written = before.slice(0, start).replace(/\[[^[\]]*\]/g, ' ')
  return { query, start, end: caret, side: /\bvs\b/i.test(written) ? 'gets' : 'gives' }
}

/** What to fill the bracket in with: the L-Points typed, else the pool's cards, those starting like it first. */
export function quickTradeSuggestions(query: string, pool: string[], limit: number): string[] {
  const typed = query.trim().toLowerCase()
  if (!typed) return []
  return parsePoints(typed) !== null ? [typed] : cardSuggestions(query, pool, limit)
}

/** The cards of `pool` that go on like `query`, those starting like it first. */
export function cardSuggestions(query: string, pool: string[], limit: number): string[] {
  const typed = query.trim().toLowerCase()
  if (!typed) return []
  const rank = (name: string) => {
    const key = name.toLowerCase()
    return key.startsWith(typed) ? 0 : key.includes(` ${typed}`) ? 1 : key.includes(typed) ? 2 : 3
  }
  return pool.map((name) => ({ name, rank: rank(name) }))
    .filter((entry) => entry.rank < 3)
    .sort((left, right) => left.rank - right.rank || left.name.localeCompare(right.name))
    .slice(0, limit)
    .map((entry) => entry.name)
}

/** The bracket holds L-Points, not a card. */
export const isQuickTradePoints = (reference: string) => parsePoints(reference) !== null
