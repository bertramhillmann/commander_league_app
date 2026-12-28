import mongoose from 'mongoose'
import { connectToDatabase } from './mongoose'
import { lookupCards, queueMissingCards, requestCards } from './scryfallCatalog.mjs'
import type { ScryfallCardIdentifier } from '~/services/scryfallService'
import gameChangerList from '../data/gameChangers.json'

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
