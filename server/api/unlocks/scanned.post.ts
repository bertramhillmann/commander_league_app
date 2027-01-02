import { Cardpool } from '../../models/Cardpool'
import { Unlock } from '../../models/Unlock'
import { cardCatalogDatabase, resolveCatalogCards } from '../../utils/cardCatalog'
import { findPrintingReleased } from '../../utils/scryfallCatalog.mjs'
import { cardPricesInCents } from '../../utils/cardPrices'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantFirstUnlocks, unlockPlayerOf, type UnlockCandidate } from '../../utils/unlocks'
import { distinctPoolNames } from '../../utils/urza'
import { cardNameKey } from '~/utils/cardpool'

/** THE ONE RING: over this, in cents (Cardmarket's trend as Scryfall has it, the printing's non-foil price). */
const RING_CENTS = 5000
const SCAN_UNLOCKS = ['ring', 'lotus', 'sisay', 'spiderman', 'kitten_2', 'indy'] as const
/** IT BELONGS IN A MUSEUM: printed before this day. */
const MUSEUM_BEFORE = '2010-01-01'
/** DEJA VU: rare or higher (Scryfall's rarities above uncommon). */
const RARE_OR_HIGHER = new Set(['rare', 'mythic', 'special', 'bonus'])

// Once all are owned, nothing more to do.
let settled = false

/**
 * A printing the card scanner is sure of (components/scanner/CardScanner `noteScannedPrinting`),
 * once per printing and scanner session. One scan may bring one of:
 * - THE ONE RING ('ring'): worth more than 50 € (server/utils/cardPrices: a printing without a
 *   price falls back to the card's preferred one). The scanner does not tell foil apart, so the
 *   non-foil price counts.
 * - ORANGE IS THE NEW GOLD ('lotus'): a mythic rare printing (the card catalog's `rarity`).
 * - A LEGEND IS BORN ('sisay'): a legendary creature (the front face's type line).
 * - DEJA VU ('spiderman'): a rare or higher printing of a card already in the player's cardpool
 *   (any printing; scanned cards only go in when the scanner saves them, after this).
 * - HARMLESS OFFERING ('kitten_2'): a Cat creature (the front face's type line, Cat among its subtypes).
 * - IT BELONGS IN A MUSEUM ('indy'): a printing released before 2010 (the catalog's released_at of that printing).
 */

/** Whether the player's cardpool holds the card already (by name, any printing). */
async function ownsCard(playerNameKey: string, name: string) {
  const pool = await Cardpool.findOne({ playerNameKey }).select('cards').lean()
  return distinctPoolNames(pool?.cards).some(entry => cardNameKey(entry) === cardNameKey(name))
}

/** The front face is a legendary creature. */
const isLegendaryCreature = (typeLine: string) => {
  const [front = ''] = typeLine.split(' // ')
  return /\bLegendary\b/i.test(front) && /\bCreature\b/i.test(front)
}
/** The printing was released before 2010 (unknown: no). */
async function isMuseumPiece(printing: { id: string, set: string, name: string }) {
  const released = await findPrintingReleased(await cardCatalogDatabase(), { id: printing.id || undefined, set: printing.set, name: printing.name })
  return /^\d{4}-\d{2}-\d{2}$/.test(released) && released < MUSEUM_BEFORE
}
/** The front face is a Cat creature. */
const isCatCreature = (typeLine: string) => {
  const [front = ''] = typeLine.split(' // ')
  return /\bCreature\b/i.test(front) && /\bCat\b/i.test(front.split(/\s+[—-]\s+/)[1] ?? '')
}
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, done: true }
  const body = await readBody<{ name?: unknown, printing?: { set?: unknown, id?: unknown } }>(event).catch(() => null)
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 200) : ''
  const set = typeof body?.printing?.set === 'string' ? body.printing.set.trim().toLowerCase().slice(0, 10) : ''
  const id = typeof body?.printing?.id === 'string' ? body.printing.id.trim().toLowerCase().slice(0, 64) : ''
  if (!name || !set) return { ok: true, done: false }

  const [[cents], { cards }] = await Promise.all([
    cardPricesInCents([{ name, printing: { set, ...(id ? { id } : {}) } }]),
    resolveCatalogCards([id ? { name, id } : { name, setCode: set }]),
  ])
  const card = cards[0] as { rarity?: string, type_line?: string } | null
  const rarity = card?.rarity
  const player = await unlockPlayerOf(session)
  const owned = rarity && RARE_OR_HIGHER.has(rarity) && await ownsCard(session.userKey, name)
  const candidates: UnlockCandidate[] = [
    ...(typeof cents === 'number' && cents > RING_CENTS ? [{ id: 'ring' as const, player }] : []),
    ...(rarity === 'mythic' ? [{ id: 'lotus' as const, player }] : []),
    ...(isLegendaryCreature(card?.type_line ?? '') ? [{ id: 'sisay' as const, player }] : []),
    ...(owned ? [{ id: 'spiderman' as const, player }] : []),
    ...(isCatCreature(card?.type_line ?? '') ? [{ id: 'kitten_2' as const, player }] : []),
    ...(card && await isMuseumPiece({ id, set, name }) ? [{ id: 'indy' as const, player }] : []),
  ]
  if (!candidates.length) return { ok: true, done: false }
  await grantFirstUnlocks(candidates)
  settled = await Unlock.countDocuments({ key: { $in: [...SCAN_UNLOCKS] }, ownerKey: { $ne: null } }) === SCAN_UNLOCKS.length
  return { ok: true, done: settled }
})
