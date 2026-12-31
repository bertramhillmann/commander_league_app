import { cardCatalogDatabase, resolveCatalogCards } from './cardCatalog'
import { findCardPower } from './scryfallCatalog.mjs'
import { grantUnlock } from './unlocks'

/**
 * TOSS A COIN TO YOUR WITCHER ('geralt', utils/unlocks): the first player to scan a creature with a
 * printed power of 10 or more into their cardpool (POST /api/players/<name>/cardpool/scan; the
 * card has to go in, banned ones don't). Creature and power are the front face's; "*" and "1+*"
 * are no number.
 */

export const GERALT_POWER = 10

let settled = false

/** The printed power as a number, or null ("*", "1+*", none). */
export const basePower = (power: unknown) => (typeof power === 'string' && /^\d+$/.test(power.trim()) ? Number(power) : null)

const isCreature = (typeLine: string) => /\bCreature\b/i.test(typeLine.split(' // ')[0] ?? '')

/** After scanned cards went into the player's cardpool. Never throws. */
export function noteScannedIntoPool(player: () => Promise<{ name: string, nameKey: string }>, names: readonly string[]) {
  if (settled || !names.length) return
  void (async () => {
    const unique = [...new Set(names)]
    const { cards } = await resolveCatalogCards(unique.map(name => ({ name })))
    const creatures = unique.filter((_, index) => isCreature((cards[index] as { type_line?: string } | null)?.type_line ?? ''))
    if (!creatures.length) return
    const db = await cardCatalogDatabase()
    for (const name of creatures) {
      const card = cards[unique.indexOf(name)] as { power?: string } | null
      const power = basePower(card?.power ?? await findCardPower(db, name))
      if (power === null || power < GERALT_POWER || settled) continue
      settled = true
      try {
        await grantUnlock('geralt', await player())
      } catch (error) {
        settled = false
        throw error
      }
      return
    }
  })().catch(error => console.error('[unlocks] TOSS A COIN TO YOUR WITCHER failed', error))
}
