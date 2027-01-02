import { Cardpool } from '../models/Cardpool'
import { resolveCatalogCards } from './cardCatalog'
import { Unlock } from '../models/Unlock'
import { grantFirstUnlocks, type UnlockCandidate } from './unlocks'
import { cardNameKey } from '~/utils/cardpool'

/**
 * MASTER ARTIFICER (unlock 'urza', utils/unlocks): the first player with more than
 * URZA_ARTIFACTS different artifacts in their cardpool: distinct card names whose front face
 * is an Artifact (artifact creatures and artifact lands too; copies and printings of one card
 * count once). Checked for a player whenever their pool gains cards: mutateCardpool
 * (server/utils/cardpoolCards: Loosters, shop, starting display, imports, deck links) and
 * completed trades (noteTradeCompleted, server/utils/tradeUnlocks). Cards the catalog does not
 * know yet don't count until it does (a later gain checks again).
 */

export const URZA_ARTIFACTS = 100

/**
 * MOTHER OF DRAGONS (unlock 'mother', utils/unlocks), checked at the same moments: the first
 * player with MOTHER_DRAGONS different Dragon creatures (front face) in their cardpool of which a
 * copy is a mythic rare printing (the copy's own printing in the catalog; a copy without one counts
 * as the card's preferred printing). One gain brings at most one of the two (grantFirstUnlocks).
 */
export const MOTHER_DRAGONS = 3

/**
 * FIND YOUR 7 DRAGONBALLS (unlock 'shenlong', utils/unlocks), checked at the same moments: the first
 * player with SHENLONG_DRAGONS different legendary Dragon creatures (front face) in their cardpool of
 * which a copy is a mythic rare printing (by printing as for MOTHER OF DRAGONS).
 */
export const SHENLONG_DRAGONS = 7

/**
 * SMAUG THE TERRIBLE (unlock 'smaug', utils/unlocks), checked at the same moments: the first player
 * with SMAUG_RARES copies of rare or mythic rare printings in their cardpool (every copy counts, by
 * its own printing as for MOTHER OF DRAGONS).
 */
export const SMAUG_RARES = 100
const SMAUG_RARITIES = new Set(['rare', 'mythic'])

/**
 * BRONZE ZOBEL (unlock 'zobel', utils/unlocks), checked at the same moments: the first player with
 * ZOBEL_COPIES copies of one card (by name) whose own printings are uncommon (by printing as for
 * SMAUG THE TERRIBLE; copies of the card in other rarities don't count).
 */
export const ZOBEL_COPIES = 7

/**
 * ARCHAEOMANCER (unlock 'mancer', utils/unlocks), checked at the same moments: the first player
 * with MANCER_SPELLS copies (every pool entry counts) of instants and sorceries (front face, by the
 * catalog's type line; cards it does not know yet don't count).
 */
export const MANCER_SPELLS = 300

/** The front face is an Instant or a Sorcery. */
export const isSpellTypeLine = (typeLine: string) => /\b(Instant|Sorcery)\b/i.test(typeLine.split(' // ')[0] ?? '')

/**
 * PLANESWALKING (unlock 'wanderer_2', utils/unlocks), checked at the same moments: the first player
 * with copies from PLANESWALK_SETS different sets in their cardpool (a copy's own printing; a copy
 * without one counts as the card's preferred printing in the catalog).
 */
export const PLANESWALK_SETS = 12

/** Different sets among the copies; `fallback` gives a name's set for copies without a printing. */
export function distinctSets(copies: PoolCopy[], fallback: (name: string) => string | null) {
  return new Set(copies.map(copy => copy.set ?? fallback(copy.name)).filter((set): set is string => Boolean(set)).map(set => set.toLowerCase())).size
}

/** Whether ZOBEL_COPIES uncommon copies share one name. */
export function hasUncommonSet(copies: PoolCopy[], rarities: ReadonlyArray<string | null>) {
  const counts = new Map<string, number>()
  copies.forEach((copy, index) => {
    if (rarities[index] === 'uncommon') counts.set(cardNameKey(copy.name), (counts.get(cardNameKey(copy.name)) ?? 0) + 1)
  })
  return [...counts.values()].some(count => count >= ZOBEL_COPIES)
}

/** Whether any name has ZOBEL_COPIES copies at all, before their rarities are looked up. */
const hasSetOfCopies = (copies: PoolCopy[]) => {
  const counts = new Map<string, number>()
  for (const copy of copies) counts.set(cardNameKey(copy.name), (counts.get(cardNameKey(copy.name)) ?? 0) + 1)
  return [...counts.values()].some(count => count >= ZOBEL_COPIES)
}

/** The front face is a Dragon creature. */
export const isDragonCreature = (typeLine: string) => {
  const [front = ''] = typeLine.split(' // ')
  const [types = '', subtypes = ''] = front.split(/\s+[—-]\s+/)
  return /\bCreature\b/i.test(types) && /\bDragon\b/i.test(subtypes)
}

/** The front face is a legendary Dragon creature. */
export const isLegendaryDragon = (typeLine: string) => isDragonCreature(typeLine) && /\bLegendary\b/i.test((typeLine.split(' // ')[0] ?? '').split(/\s+[—-]\s+/)[0] ?? '')

/** Copies in a stored pool with their printing, if any (old pools hold plain names). */
function poolCopies(cards: unknown) {
  return (Array.isArray(cards) ? cards : []).flatMap((card) => {
    if (typeof card === 'string') return card.trim() ? [{ name: card.trim() }] : []
    if (typeof card?.name !== 'string' || !card.name.trim()) return []
    const set = typeof card.printing?.set === 'string' ? card.printing.set.toLowerCase() : ''
    const id = typeof card.printing?.id === 'string' ? card.printing.id.toLowerCase() : ''
    return [{ name: card.name.trim() as string, ...(set ? { set } : {}), ...(id ? { id } : {}) }]
  })
}

type PoolCopy = ReturnType<typeof poolCopies>[number]

const printingKey = (copy: PoolCopy) => `${cardNameKey(copy.name)}|${copy.id ?? copy.set ?? ''}`

/** Each copy's rarity by its own printing (null: not known yet); one catalog lookup per printing. */
async function copyRarities(copies: PoolCopy[]) {
  const printings = [...new Map(copies.map(copy => [printingKey(copy), copy])).values()]
  if (!printings.length) return []
  const { cards } = await resolveCatalogCards(printings.map(copy => copy.id ? { name: copy.name, id: copy.id } : copy.set ? { name: copy.name, setCode: copy.set } : { name: copy.name }))
  const rarity = new Map(printings.map((copy, index) => [printingKey(copy), (cards[index] as { rarity?: string } | null)?.rarity ?? null]))
  return copies.map(copy => rarity.get(printingKey(copy)) ?? null)
}

/** Dragon creatures with a mythic copy, by name, among the given dragon names. */
function mythicDragons(copies: PoolCopy[], rarities: ReadonlyArray<string | null>, dragonKeys: ReadonlySet<string>) {
  return new Set(copies.filter((copy, index) => rarities[index] === 'mythic' && dragonKeys.has(cardNameKey(copy.name))).map(copy => cardNameKey(copy.name))).size
}

type Player = { name: string, nameKey: string }

/** The front face of the type line is an Artifact. */
/**
 * THE COLLECTOR (unlock 'ouphe', utils/unlocks), checked at the same moments: the first player with
 * COLLECTOR_NAMES different cards (by name, case-insensitive; any printing, foil or not) in their cardpool.
 */
export const COLLECTOR_NAMES = 1000

export const isArtifactTypeLine = (typeLine: string) => /\bArtifact\b/i.test(typeLine.split(' // ')[0] ?? '')

/** Different card names (case-insensitive, by cardNameKey) in a stored pool: old pools hold plain names. */
export function distinctPoolNames(cards: unknown): string[] {
  const names = new Map<string, string>()
  for (const card of Array.isArray(cards) ? cards : []) {
    const name = typeof card === 'string' ? card : typeof card?.name === 'string' ? card.name : ''
    if (name.trim() && !names.has(cardNameKey(name))) names.set(cardNameKey(name), name.trim())
  }
  return [...names.values()]
}

/** How many of the names are artifacts, by their catalog type lines (null: not known yet). */
export function countArtifacts(typeLines: ReadonlyArray<string | null | undefined>) {
  return typeLines.filter(typeLine => typeLine && isArtifactTypeLine(typeLine)).length
}

const POOL_UNLOCKS = ['urza', 'mother', 'smaug', 'zobel', 'mancer', 'wanderer_2', 'ouphe', 'shenlong']
// Once all are owned, nothing more to watch.
let settled = false
// One check per player at a time; a gain during a check runs it once more afterwards.
const running = new Map<string, boolean>()

async function checkPool(player: Player) {
  const pool = await Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards').lean()
  const names = distinctPoolNames(pool?.cards)
  const copies = poolCopies(pool?.cards)
  const sevenOfOne = hasSetOfCopies(copies)
  if (names.length < MOTHER_DRAGONS && !sevenOfOne) return
  const { cards } = await resolveCatalogCards(names.map(name => ({ name })))
  const typeLines = names.map((_, index) => (cards[index] as { type_line?: string } | null)?.type_line ?? null)
  const candidates: UnlockCandidate[] = []
  if (countArtifacts(typeLines) > URZA_ARTIFACTS) candidates.push({ id: 'urza', player })
  const dragons = new Set(names.filter((_, index) => isDragonCreature(typeLines[index] ?? '')).map(cardNameKey))
  const rarities = dragons.size >= MOTHER_DRAGONS || copies.length >= SMAUG_RARES || sevenOfOne ? await copyRarities(copies) : []
  if (dragons.size >= MOTHER_DRAGONS && mythicDragons(copies, rarities, dragons) >= MOTHER_DRAGONS) {
    candidates.push({ id: 'mother', player })
  }
  const legendaryDragons = new Set(names.filter((_, index) => isLegendaryDragon(typeLines[index] ?? '')).map(cardNameKey))
  if (legendaryDragons.size >= SHENLONG_DRAGONS && mythicDragons(copies, rarities, legendaryDragons) >= SHENLONG_DRAGONS) {
    candidates.push({ id: 'shenlong', player })
  }
  if (rarities.filter(rarity => rarity && SMAUG_RARITIES.has(rarity)).length >= SMAUG_RARES) candidates.push({ id: 'smaug', player })
  if (sevenOfOne && hasUncommonSet(copies, rarities)) candidates.push({ id: 'zobel', player })
  const catalogSets = new Map(names.map((name, index) => [cardNameKey(name), (cards[index] as { set?: string } | null)?.set ?? null]))
  if (distinctSets(copies, name => catalogSets.get(cardNameKey(name)) ?? null) >= PLANESWALK_SETS) candidates.push({ id: 'wanderer_2', player })
  if (copies.length >= MANCER_SPELLS) {
    const spellNames = new Set(names.filter((_, index) => isSpellTypeLine(typeLines[index] ?? '')).map(cardNameKey))
    if (copies.filter(copy => spellNames.has(cardNameKey(copy.name))).length >= MANCER_SPELLS) candidates.push({ id: 'mancer', player })
  }
  if (names.length >= COLLECTOR_NAMES) candidates.push({ id: 'ouphe', player })
  if (!candidates.length || settled) return
  await grantFirstUnlocks(candidates)
  settled = await Unlock.countDocuments({ key: { $in: POOL_UNLOCKS }, ownerKey: { $ne: null } }) === POOL_UNLOCKS.length
}

/** A player's cardpool just gained cards (written already). Never throws. */
export function noteCardpoolGrown(player: Player) {
  if (settled || !player.nameKey) return
  if (running.has(player.nameKey)) {
    running.set(player.nameKey, true)
    return
  }
  running.set(player.nameKey, false)
  const run = async () => {
    try {
      await checkPool(player)
    } catch (error) {
      console.error('[unlocks] Master Artificer check failed', error)
    }
    if (running.get(player.nameKey) && !settled) {
      running.set(player.nameKey, false)
      return run()
    }
    running.delete(player.nameKey)
  }
  void run()
}
