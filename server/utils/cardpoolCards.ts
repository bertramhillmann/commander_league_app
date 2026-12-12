import { Cardpool } from '../models/Cardpool'
import { enqueueCardNames } from './cardCatalog'
import { ensurePlayerExists, formatCardName } from './playerData'
import { cardNameKey, type CardPrinting, type CardpoolCardRecord } from '~/utils/cardpool'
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
    return [{
      name: formatCardName(card.name),
      ...(printing ? { printing } : {}),
      ...(purchaseId ? { purchaseId } : {}),
      ...(purchaseId && card.claimed === true ? { claimed: true } : {}),
    }]
  })
}

export async function loadCardpoolCards(playerNameKey: string) {
  const pool = await Cardpool.findOne({ playerNameKey }).select('cards').lean()
  return normalizeStoredCards(pool?.cards)
}

/**
 * Read, change, write: the revision check makes a concurrent write retry with
 * fresh data instead of being overwritten. `change` returns null for "no change".
 */
async function mutateCardpool(
  player: { name: string, nameKey: string },
  change: (cards: CardpoolCardRecord[]) => CardpoolCardRecord[] | null,
) {
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const pool = await Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards revision').lean()
    const next = change(normalizeStoredCards(pool?.cards))
    if (!next) return

    if (!pool) {
      try {
        await Cardpool.create({ playerName: player.name, playerNameKey: player.nameKey, cards: next, revision: 1 })
        return
      } catch (error: any) {
        if (error?.code === 11000) continue // created meanwhile: retry against it
        throw error
      }
    }

    const result = await Cardpool.updateOne(
      { _id: pool._id, revision: pool.revision ?? null },
      { $set: { cards: next, playerName: player.name }, $inc: { revision: 1 } },
    )
    if (result.matchedCount === 1) return
  }
  throw createError({ statusCode: 409, statusMessage: 'The cardpool changed meanwhile, please try again' })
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

  await mutateCardpool(player, (cards) => applyPurchaseCards(cards, purchaseId, cardNames, printingFor))
  if (cardNames.length) await queueCardData(cardNames)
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
    next.push({ name, purchaseId, ...(printing ? { printing } : {}) })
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

export { normalizePrinting }
