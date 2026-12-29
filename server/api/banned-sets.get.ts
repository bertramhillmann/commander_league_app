import { cardCatalogDatabase } from '../utils/cardCatalog'
import { loadBannedSets } from '../utils/cardSources'
import { setLineage } from '../utils/scryfallCatalog.mjs'
import type { BannedSetLineage } from '~/utils/leagueSettings'

const CACHE_MS = 10 * 60_000
let cached: { key: string, at: number, sets: BannedSetLineage[] } | null = null

/**
 * The league's banned sets (admin page "Settings") with the sets they belong to,
 * so /rules/sets can mark March of the Machine for its banned Multiverse Legends
 * sheet. Readable without signing in, like the page.
 */
export default defineEventHandler(async (event) => {
  const codes = await loadBannedSets()
  const key = codes.join(',')
  if (!cached || cached.key !== key || Date.now() - cached.at > CACHE_MS) {
    const db = await cardCatalogDatabase()
    const sets: BannedSetLineage[] = []
    for (const code of codes) {
      sets.push(await setLineage(db, code).catch(() => ({ code, name: '', parents: [] })))
    }
    cached = { key, at: Date.now(), sets }
  }
  setResponseHeader(event, 'Cache-Control', 'public, max-age=300')
  return { sets: cached.sets }
})
