import { cardCatalogDatabase } from './cardCatalog'
import { findTokenFace } from './scryfallCatalog.mjs'

// What the table needs to know of a token a card makes: a planeswalker token enters with its
// printed loyalty, as a planeswalker card does; its power counts for CRATERHOOF BEHEMOTH (server/utils/boardUnlocks).
export type TokenFace = { typeLine: string, loyalty: string, power: string, toughness: string }

const SCRYFALL_ID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i
// A token is made a moment after it is asked for, not after a slow Scryfall: what has not come
// by then is kept for the next one.
const WAIT_MS = 2500

const known = new Map<string, TokenFace>()
const pending = new Map<string, Promise<TokenFace | undefined>>()

/** Looks up a token's face by its Scryfall id, so knownTokenFace has it when the token is made. */
export async function lookupTokenFace(id: unknown) {
  if (typeof id !== 'string' || !SCRYFALL_ID.test(id)) return
  const key = id.toLowerCase()
  if (known.has(key)) return
  let request = pending.get(key)
  if (!request) {
    request = cardCatalogDatabase()
      .then(db => findTokenFace(db, key) as Promise<{ type_line: string, loyalty: string, power?: string, toughness?: string }>)
      .then(({ type_line, loyalty, power, toughness }) => {
        const face = { typeLine: String(type_line ?? '').slice(0, 200), loyalty: String(loyalty ?? '').slice(0, 10), power: String(power ?? '').slice(0, 10), toughness: String(toughness ?? '').slice(0, 10) }
        if (known.size > 5000) known.clear()
        known.set(key, face)
        return face
      })
      // Scryfall cooling down or unreachable: the token is made without it, asked again next time.
      .catch(() => undefined)
      .finally(() => pending.delete(key))
    pending.set(key, request)
  }
  await Promise.race([request, new Promise(resolve => setTimeout(resolve, WAIT_MS))])
}

export function knownTokenFace(id: unknown) {
  return typeof id === 'string' ? known.get(id.toLowerCase()) : undefined
}
