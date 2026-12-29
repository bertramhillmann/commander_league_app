import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { PrizePoolLanguage } from '~/utils/prizePoolItems'

// What a prize-pool item is, read from its description. Admins write them in one
// style: "Path to Exile PF20 #1 F" (card, set, number, foil or non-foil) and "RVR
// Collector Booster". Items of the same product share one market price; a German
// copy is another product than an English one (its key ends in "|de").

export type BoosterKind = 'play' | 'set' | 'collector' | 'unspecified'

export interface PrizePoolProduct {
  /** Same key: same product, same market price. */
  key: string
  type: 'card' | 'booster' | 'other'
  /** The product's name without set, number and finish; the description for anything else. */
  name: string
  /** Set code in capitals; empty for other products. */
  set: string
  number: string
  foil: boolean
  boosterKind?: BoosterKind
  language: PrizePoolLanguage
}

const BOOSTER_KINDS: Record<string, BoosterKind> = {
  play: 'play', draft: 'play', set: 'set', collector: 'collector', sammler: 'collector',
}
export const BOOSTER_KIND_LABELS: Record<BoosterKind, string> = {
  play: 'Play / Draft Booster', set: 'Set Booster', collector: 'Collector Booster', unspecified: 'Booster',
}

// Set codes only in capitals: "Play Booster" names no set.
const CARD = /^(.+?)\s+([A-Z0-9]{3,6})\s+#\s?([A-Za-z0-9★†-]+)\s+(NF|F|Nonfoil|Foil)$/
const BOOSTER = /^([A-Z0-9]{3,6})\s+(?:(Play|Draft|Set|Collector|Sammler)[\s-]*)?Booster$/i

const clean = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ')

export function parsePrizePoolProduct(description: string, language: PrizePoolLanguage = 'en'): PrizePoolProduct {
  const product = parseProduct(clean(description))
  // English keeps the keys the market prices were saved under.
  return language === 'de' ? { ...product, key: `${product.key}|de`, language } : { ...product, language }
}

function parseProduct(text: string): Omit<PrizePoolProduct, 'language'> {
  const card = CARD.exec(text)
  if (card) {
    const [, name, set, rawNumber, finish] = card as unknown as [string, string, string, string, string]
    const number = rawNumber.replace(/^0+(?=.)/, '')
    const foil = !/^n/i.test(finish)
    return { key: ['card', name.toLowerCase(), set, number.toLowerCase(), foil ? 'foil' : 'nonfoil'].join('|'), type: 'card', name, set, number, foil }
  }

  const booster = BOOSTER.exec(text)
  if (booster && booster[1] === booster[1]!.toUpperCase()) {
    const set = booster[1]!
    const boosterKind = booster[2] ? BOOSTER_KINDS[booster[2].toLowerCase()]! : 'unspecified'
    return { key: ['booster', set, boosterKind].join('|'), type: 'booster', name: `${set} ${BOOSTER_KIND_LABELS[boosterKind]}`, set, number: '', foil: false, boosterKind }
  }

  return { key: `other|${text.toLowerCase()}`, type: 'other', name: text, set: '', number: '', foil: false }
}

/** What was recognised, in one line: "Single card · INR · #438 · Foil", "… · German" for a German one. */
export function describePrizePoolProduct(product: PrizePoolProduct, setName?: string) {
  const set = setName ? `${setName} (${product.set})` : product.set
  const german = product.language === 'de' ? ['German'] : []
  if (product.type === 'card') return ['Single card', set, `#${product.number}`, product.foil ? 'Foil' : 'Non-foil', ...german].join(' · ')
  if (product.type === 'booster') return ['Booster', set, BOOSTER_KIND_LABELS[product.boosterKind!], ...german].join(' · ')
  return ['Other product', ...german].join(' · ')
}

/** How an item is named to the players: "Path to Exile PF20 #1 F", "… (German)" for a German copy. */
export function prizePoolItemLabel(description: string, language: PrizePoolLanguage = 'en') {
  return language === 'de' ? `${description} (German)` : description
}

export function scryfallProductUrl(product: PrizePoolProduct) {
  return product.type === 'card'
    ? `https://scryfall.com/card/${product.set.toLowerCase()}/${encodeURIComponent(product.number.toLowerCase())}`
    : ''
}

/** Cardmarket's search for the product, until an admin saves the exact link. */
export function cardmarketSearchUrl(product: PrizePoolProduct, setName?: string) {
  const text = product.type === 'booster'
    ? `${setName ?? product.set} ${product.boosterKind === 'play' || product.boosterKind === 'unspecified' ? '' : BOOSTER_KIND_LABELS[product.boosterKind!].replace(' Booster', '')} Booster`
    : product.name
  return `https://www.cardmarket.com/en/Magic/Products/Search?${new URLSearchParams({ searchString: clean(text) })}`
}

/** The link as saved: https on cardmarket.com only. '' for an empty one, null for anything else. */
export function readCardmarketUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value !== 'string' || value.length > 2048) return null
  let raw = value.trim()
  if (!raw) return ''
  if (/^(www\.)?cardmarket\.com(?:\/|$)/i.test(raw)) raw = `https://${raw}`
  try {
    const url = new URL(raw)
    const allowed = url.protocol === 'https:' && ['cardmarket.com', 'www.cardmarket.com'].includes(url.hostname)
      && !url.username && !url.password && !url.port
    return allowed ? url.href : null
  } catch {
    return null
  }
}

/** Two spellings of a card name are the same card; the front face is enough for a double-faced one. */
export function isSameCardName(written: string, actual: string) {
  const key = (value: string) => normalizeDeckIdentityKey(value.normalize('NFD').replace(/[\u0300-\u036f'’]/g, ''))
  return [actual, ...actual.split(' // ')].some((name) => key(name) === key(written))
}
