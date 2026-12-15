import mongoose from 'mongoose'
import { connectToDatabase } from './mongoose'
import { gameChangerNames, lookupCards, queueMissingCards, requestCards } from './scryfallCatalog.mjs'
import type { ScryfallCardIdentifier } from '~/services/scryfallService'

export async function cardCatalogDatabase() {
  await connectToDatabase()
  return mongoose.connection.db!
}

/** Names of the official game changers, as card keys. Empty until Scryfall has answered once. */
export async function gameChangers(): Promise<Set<string>> {
  return new Set(await gameChangerNames(await cardCatalogDatabase()))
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
