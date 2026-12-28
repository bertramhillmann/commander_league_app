import { cardCatalogDatabase } from '../../utils/cardCatalog'
import { findCardTokens } from '../../utils/scryfallCatalog.mjs'
import type { CardToken } from '../../../utils/play'

// Answers repeat questions from memory: every player at a table hovers the same cards.
const known = new Map<string, CardToken[]>()
const pending = new Map<string, Promise<CardToken[]>>()

export default defineEventHandler(async (event) => {
  const { name } = getQuery(event)
  if (typeof name !== 'string' || !name.trim() || name.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'Card name is required' })
  }
  const key = name.trim().toLowerCase()
  const cached = known.get(key)
  if (cached) return cached
  let request = pending.get(key)
  if (!request) {
    request = cardCatalogDatabase()
      .then(db => findCardTokens(db, name.trim()) as Promise<CardToken[]>)
      .finally(() => pending.delete(key))
    pending.set(key, request)
  }
  try {
    const tokens = (await request).slice(0, 12)
    if (known.size > 5000) known.clear()
    known.set(key, tokens)
    return tokens
  } catch {
    // Scryfall cooling down or unreachable: no token buttons for now, try again later.
    return []
  }
})
