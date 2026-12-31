import { Cardpool } from '../models/Cardpool'
import { cardCatalogDatabase, enqueueCardNames } from './cardCatalog'
import { requestCards } from './scryfallCatalog.mjs'
import { ensurePlayerExists, formatCardName } from './playerData'
import { notifyWantedCardsGained } from './wantlistAlerts'
import { noteCardpoolGrown } from './urza'
import { CARD_SOURCES, cardNameKey, type CardPrinting, type CardpoolCardRecord, type CardSource } from '~/utils/cardpool'
import type { LoosterCardPrinting } from '~/utils/loosterPurchases'

const MAX_WRITE_ATTEMPTS = 5

function normalizePrinting(value: unknown): CardPrinting | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Partial<CardPrinting>
  const set = typeof raw.set === 'string' ? raw.set.trim().toLowerCase() : ''
  if (!set) return undefined
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().toLowerCase() : undefined
  const collectorNumber = typeof raw.collectorNumber === 'string' && raw.collectorNumber.trim()
    ? raw.collectorNumber.trim()
    : undefined
  return { set, ...(id ? { id } : {}), ...(collectorNumber ? { collectorNumber } : {}) }
}

/** Stored cards as objects; older pools hold plain names. */
export function normalizeStoredCards(cards: unknown): CardpoolCardRecord[] {
  if (!Array.isArray(cards)) return []
  return cards.flatMap((card) => {
    if (typeof card === 'string') return card.trim() ? [{ name: formatCardName(card) }] : []
    if (!card || typeof card !== 'object' || typeof card.name !== 'string' || !card.name.trim()) return []
    const printing = normalizePrinting(card.printing)
    const purchaseId = typeof card.purchaseId === 'string' && card.purchaseId ? card.purchaseId : undefined
    const source = CARD_SOURCES.includes(card.source) ? card.source as CardSource : undefined
    const foilAt = card.foil === true && card.foilAt ? new Date(card.foilAt) : undefined
    return [{
      name: formatCardName(card.name),
      ...(printing ? { printing } : {}),
      ...(source ? { source } : {}),
      ...(card.irregular === true ? { irregular: true } : {}),
      ...(card.foil === true ? { foil: true } : {}),
      ...(foilAt && !Number.isNaN(foilAt.getTime()) ? { foilAt } : {}),
      ...(purchaseId ? { purchaseId } : {}),
      ...(purchaseId && card.claimed === true ? { claimed: true } : {}),
    }]
  })
}

export async function loadCardpoolCards(playerNameKey: string) {
  const pool = await Cardpool.findOne({ playerNameKey }).select('cards').lean()
  return normalizeStoredCards(pool?.cards)
}

/** Names (each once) of the cards that have more copies in `next` than in `current`. */
function gainedCardNames(current: CardpoolCardRecord[], next: CardpoolCardRecord[]) {
  const copies = (cards: CardpoolCardRecord[]) => {
    const counts = new Map<string, { name: string, count: number }>()
    for (const card of cards) {
      const key = cardNameKey(card.name)
      const entry = counts.get(key)
      if (entry) entry.count++
      else counts.set(key, { name: card.name, count: 1 })
    }
    return counts
  }
  const before = copies(current)
  return [...copies(next)].filter(([key, entry]) => entry.count > (before.get(key)?.count ?? 0)).map(([, entry]) => entry.name)
}

/**
 * Read, change, write: the revision check makes a concurrent write retry with
 * fresh data instead of being overwritten. `change` returns null for "no change".
 * Returns the names of the cards that gained copies in the write that went through.
 */
export async function mutateCardpool(
  player: { name: string, nameKey: string },
  change: (cards: CardpoolCardRecord[]) => CardpoolCardRecord[] | null,
): Promise<{ gained: string[] }> {
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const pool = await Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards revision').lean()
    const current = normalizeStoredCards(pool?.cards)
    const next = change(current)
    if (!next) return { gained: [] }

    if (!pool) {
      try {
        await Cardpool.create({ playerName: player.name, playerNameKey: player.nameKey, cards: next, revision: 1 })
        return grown(player, gainedCardNames(current, next))
      } catch (error: any) {
        if (error?.code === 11000) continue // created meanwhile: retry against it
        throw error
      }
    }

    const result = await Cardpool.updateOne(
      { _id: pool._id, revision: pool.revision ?? null },
      { $set: { cards: next, playerName: player.name }, $inc: { revision: 1 } },
    )
    if (result.matchedCount === 1) return grown(player, gainedCardNames(current, next))
  }
  throw createError({ statusCode: 409, statusMessage: 'The cardpool changed meanwhile, please try again' })
}

/** After a write that went through: a pool that gained cards may make Urza's (server/utils/urza). */
function grown(player: { name: string, nameKey: string }, gained: string[]) {
  if (gained.length) noteCardpoolGrown(player)
  return { gained }
}

function queueCardData(names: string[]) {
  return enqueueCardNames(names).catch((error) => console.warn('[Card catalog] Could not queue cardpool cards', error?.name))
}

/**
 * Makes sure the pool holds each name at least once (an Archidekt deck shows
 * what the player owns; it never adds copies of cards already there).
 */
export async function ensureCardsInPool(playerName: string, names: string[]) {
  const player = await ensurePlayerExists(playerName)
  const wanted = [...new Map(names.map(formatCardName).filter(Boolean).map((name) => [cardNameKey(name), name])).values()]
  if (wanted.length === 0) return

  await mutateCardpool(player, (cards) => {
    const owned = new Set(cards.map((card) => cardNameKey(card.name)))
    const missing = wanted.filter((name) => !owned.has(cardNameKey(name)))
    return missing.length ? [...cards, ...missing.map((name) => ({ name }))] : null
  })
  await queueCardData(wanted)
}

/** Printing of a looster card: its chosen printing, else the looster's set. */
export function loosterCardPrinting(name: string, printings: LoosterCardPrinting[], loosterSet: string): CardPrinting | undefined {
  const chosen = printings.find((printing) => cardNameKey(printing.name) === cardNameKey(name))
  if (chosen?.setCode) {
    // https://scryfall.com/card/<set>/<collector number>/<slug>
    const collectorNumber = chosen.scryfallUrl.match(/scryfall\.com\/card\/[^/]+\/([^/]+)/)?.[1]
    return normalizePrinting({ set: chosen.setCode, collectorNumber: collectorNumber ? decodeURIComponent(collectorNumber) : undefined })
  }
  return normalizePrinting({ set: loosterSet })
}

/**
 * Puts a looster's cards into the pool as copies of their own: one per card,
 * tagged with the purchase. Re-running it (after the purchase is edited)
 * replaces that purchase's copies. A card that sits in the pool without a
 * source (added before copies were tracked) is claimed instead of doubled.
 */
export async function syncPurchaseCards(
  playerName: string,
  purchaseId: string,
  names: string[],
  printingFor: (name: string) => CardPrinting | undefined,
) {
  const player = await ensurePlayerExists(playerName)
  const cardNames = names.map(formatCardName).filter(Boolean)

  const { gained } = await mutateCardpool(player, (cards) => applyPurchaseCards(cards, purchaseId, cardNames, printingFor))
  void notifyWantedCardsGained(player, gained, 'opened', `${purchaseId}:${gained.map(cardNameKey).sort().join('|')}`)
  if (cardNames.length) await queueCardData(cardNames)
}

/**
 * Puts a single card bought in the shop into the pool, always as a new copy:
 * unlike a looster's cards it never claims a copy the player already has.
 */
export async function addShopCard(playerName: string, purchaseId: string, cardName: string) {
  const player = await ensurePlayerExists(playerName)
  const name = formatCardName(cardName)
  const { gained } = await mutateCardpool(player, (cards) => [...cards, { name, purchaseId, source: 'shop' }])
  void notifyWantedCardsGained(player, gained, 'bought', purchaseId)
  await queueCardData([name])
}

/** The pool after (re)placing one purchase's cards; null when nothing changes. Pure, see syncPurchaseCards. */
export function applyPurchaseCards(
  cards: CardpoolCardRecord[],
  purchaseId: string,
  names: string[],
  printingFor: (name: string) => CardPrinting | undefined,
): CardpoolCardRecord[] | null {
  const previous = new Map(
    cards.filter((card) => card.purchaseId === purchaseId).map((card) => [cardNameKey(card.name), card.printing]),
  )
  const next = withoutPurchase(cards, purchaseId)
  if (names.length === 0 && previous.size === 0) return null

  for (const name of names) {
    const key = cardNameKey(name)
    const printing = printingFor(name) ?? previous.get(key)
    const unclaimed = next.find((card) => !card.purchaseId && cardNameKey(card.name) === key)
    if (unclaimed) {
      unclaimed.purchaseId = purchaseId
      unclaimed.claimed = true
      if (printing) unclaimed.printing = printing
      continue
    }
    next.push({ name, purchaseId, source: 'looster', ...(printing ? { printing } : {}) })
  }
  return next
}

/**
 * The pool without one purchase's copies. Copies it claimed (they were in the
 * pool before) stay, as plain entries again.
 */
function withoutPurchase(cards: CardpoolCardRecord[], purchaseId: string) {
  return cards.flatMap((card) => {
    if (card.purchaseId !== purchaseId) return [{ ...card }]
    if (!card.claimed) return []
    return [{ name: card.name, ...(card.printing ? { printing: card.printing } : {}) }]
  })
}

/** Takes a deleted purchase's copies out of the pool. */
export async function removePurchaseCards(playerName: string, purchaseId: string) {
  const player = await ensurePlayerExists(playerName)
  await mutateCardpool(player, (cards) =>
    cards.some((card) => card.purchaseId === purchaseId) ? withoutPurchase(cards, purchaseId) : null)
}

/** Sets the printing of every copy of one card. Returns how many copies changed. */
export async function setCardpoolPrinting(playerName: string, cardName: string, printing: CardPrinting) {
  const player = await ensurePlayerExists(playerName)
  const key = cardNameKey(cardName)
  let changed = 0
  await mutateCardpool(player, (cards) => {
    changed = 0
    const next = cards.map((card) => {
      if (cardNameKey(card.name) !== key) return card
      changed++
      return { ...card, printing }
    })
    return changed ? next : null
  })
  return changed
}

// ── Printings: every copy belongs to a real set ──────────────────────────────

type CatalogCard = { id: string, name: string, set: string, set_name?: string, layout?: string, collector_number?: string }

const ART_SERIES_SET = /^a[a-z0-9]{3,4}$/

/** Art Series cards (and the like) are no printing a cardpool card should show. */
function isPlayableCatalogCard(card: CatalogCard | null | undefined): card is CatalogCard {
  return Boolean(card) && card!.layout !== 'art_series' && !/\bart series\b/i.test(card!.set_name ?? '')
}

export function catalogPrinting(card: CatalogCard): CardPrinting {
  return {
    id: card.id.toLowerCase(),
    set: card.set.toLowerCase(),
    ...(card.collector_number ? { collectorNumber: card.collector_number } : {}),
  }
}

/**
 * Gives every copy in the pool a printing of a real set: copies without one get
 * the card's default printing, copies on an Art Series print get moved off it.
 * Cards the catalog does not know yet are queued and pinned on a later call.
 * Writes only when something changes. Returns how many copies changed.
 */
export async function pinCardpoolPrintings(player: { name: string, nameKey: string }) {
  const cards = await loadCardpoolCards(player.nameKey)
  const unpinned = [...new Set(cards.filter((card) => !card.printing).map((card) => card.name))]
  const suspicious = [...new Map(cards
    .filter((card) => card.printing && ART_SERIES_SET.test(card.printing.set))
    .map((card) => [cardNameKey(card.name) + '|' + (card.printing!.id ?? card.printing!.set), card])).values()]
  if (!unpinned.length && !suspicious.length) return 0

  const db = await cardCatalogDatabase()
  const checked = suspicious.length
    ? (await requestCards(db, suspicious.map((card) => card.printing!.id
        ? { name: card.name, id: card.printing!.id }
        : { name: card.name, setCode: card.printing!.set }))).cards as Array<CatalogCard | null>
    : []
  // Copies on a non-game printing: by name and printing.
  const replace = new Set(suspicious.flatMap((card, index) => {
    const found = checked[index]
    return found && !isPlayableCatalogCard(found) ? [cardNameKey(card.name) + '|' + (card.printing!.id ?? card.printing!.set)] : []
  }))
  const names = [...new Set([...unpinned, ...suspicious.filter((card) => replace.has(cardNameKey(card.name) + '|' + (card.printing!.id ?? card.printing!.set))).map((card) => card.name)])]
  if (!names.length) return 0

  const defaults = (await requestCards(db, names.map((name) => ({ name })))).cards as Array<CatalogCard | null>
  const printingByName = new Map<string, CardPrinting>()
  names.forEach((name, index) => {
    const found = defaults[index]
    if (isPlayableCatalogCard(found)) printingByName.set(cardNameKey(name), catalogPrinting(found))
  })
  if (!printingByName.size) return 0

  let changed = 0
  await mutateCardpool(player, (current) => {
    changed = 0
    const next = current.map((card) => {
      const key = cardNameKey(card.name)
      const printing = printingByName.get(key)
      if (!printing) return card
      const needs = !card.printing || replace.has(key + '|' + (card.printing.id ?? card.printing.set))
      if (!needs) return card
      changed++
      return { ...card, printing }
    })
    return changed ? next : null
  })
  return changed
}

export { normalizePrinting }
