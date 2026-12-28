import mongoose from 'mongoose'
import { connectToDatabase } from './mongoose'
import { lookupCards, queueMissingCards, requestCards } from './scryfallCatalog.mjs'
import type { ScryfallCardIdentifier } from '~/services/scryfallService'
import { cardNameKey, type ComboPartner } from '../../utils/cardpool'
import gameChangerList from '../data/gameChangers.json'
import comboList from '../data/combos.json'
import comboOverrides from '../data/comboOverrides.json'

export async function cardCatalogDatabase() {
  await connectToDatabase()
  return mongoose.connection.db!
}

const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

// The league's game changers for the season: the official list as Scryfall had it when
// the season's snapshot was taken (scripts/fetchGameChangers.mjs). Changes to the official
// list during the season do not count; a card's own Scryfall data is never asked.
const seasonCards: { name: string, faces?: string[] }[] = gameChangerList.cards
const seasonGameChangers: ReadonlySet<string> = new Set(seasonCards.flatMap(card =>
  [card.name, ...card.name.split(' // '), ...(card.faces ?? [])].map(normalizeName)))

/** Names of the season's game changers, as card keys (every face name, normalized). */
export async function gameChangers(): Promise<Set<string>> {
  return new Set(seasonGameChangers)
}

// The league's 2-card combos for the season (scripts/fetchCombos.mjs), plus and minus
// the exceptions kept by hand in comboOverrides.json. Order does not matter in a pair.
type SeasonCombo = { cards: string[], commander?: string }
const pairKey = (cards: string[]) => cards.map(normalizeName).sort().join('|')
const addedCombos: SeasonCombo[] = comboOverrides.add as SeasonCombo[]
const removedCombos = new Set((comboOverrides.remove as SeasonCombo[]).map(combo => pairKey(combo.cards)))
const seasonCombos = [...new Map([...comboList.combos as SeasonCombo[], ...addedCombos]
  .map(combo => [pairKey(combo.cards), combo])).entries()]
  .filter(([key]) => !removedCombos.has(key))
  .map(([, combo]) => combo)

/**
 * The listed 2-card combos among these cards: each card's partners, by card key.
 * A double-faced card is found by its full name and by its front face alone.
 */
export function comboPartners(names: Iterable<string>): Map<string, ComboPartner[]> {
  const owned = new Map<string, string>()
  const fronts = new Map<string, string>()
  for (const name of names) {
    owned.set(normalizeName(name), name)
    if (name.includes(' // ')) fronts.set(normalizeName(name.split(' // ')[0]!), name)
  }
  const find = (name: string) => owned.get(normalizeName(name))
    ?? (name.includes(' // ') ? owned.get(normalizeName(name.split(' // ')[0]!)) : fronts.get(normalizeName(name)))

  const partners = new Map<string, ComboPartner[]>()
  const add = (name: string, partner: string, commander?: string) => {
    const key = cardNameKey(name)
    partners.set(key, [...(partners.get(key) ?? []), { name: partner, ...(commander ? { commander } : {}) }])
  }
  for (const combo of seasonCombos) {
    const left = find(combo.cards[0]!)
    const right = left && find(combo.cards[1]!)
    if (!left || !right) continue
    const commander = combo.commander && find(combo.commander)
    add(left, right, commander)
    add(right, left, commander)
  }
  return partners
}

export async function enqueueCardNames(names: string[]) {
  const identifiers: ScryfallCardIdentifier[] = [...new Set(names)].map(name => ({ name }))
  const db = await cardCatalogDatabase()
  await queueMissingCards(db, identifiers, await lookupCards(db, identifiers))
}

export async function resolveCatalogCards(identifiers: ScryfallCardIdentifier[], wait = false) {
  const db = await cardCatalogDatabase()
  let result = await requestCards(db, identifiers)
  // Interactive validation can wait for the worker. Ordinary renders return immediately.
  if (wait && result.pending.some(Boolean)) {
    for (let attempt = 0; attempt < 8; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 750))
      result = await requestCards(db, identifiers)
      if (!result.pending.some(Boolean)) break
    }
  }
  return result
}
