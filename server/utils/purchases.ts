import { createError } from 'h3'
import type { IPlayerPurchase, IPurchaseReturnRequest, IPurchaseWitness } from '../models/Player'
import { resolveCatalogCards } from './cardCatalog'
import { normalizeCardNames } from './playerData'
import { formatPurchaseDate, type LoosterCardPrinting, type LoosterPurchaseRecord } from '~/utils/loosterPurchases'
import type { PurchaseReturnRequest } from '~/utils/shopReturns'
import type { LoosterWitness } from '~/utils/loosterWitness'

export function parseCardListInput(cards: string[] | string | undefined) {
  if (Array.isArray(cards)) return cards
  if (typeof cards !== 'string') return []

  return cards
    .split(/[,\n\r]+/)
    .map((card) => card.trim())
    .filter(Boolean)
}

export async function validateAndCanonicalizeCards(cards: string[] | string | undefined, setCode?: string) {
  const requestedCards = normalizeCardNames(parseCardListInput(cards))
  if (requestedCards.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'At least one card is required' })
  }

  const lookup = await resolveCatalogCards(requestedCards.map(name => ({ name, setCode })), true)
  if (lookup.pending.some(Boolean)) {
    throw createError({ statusCode: 503, statusMessage: 'Card lookup is still pending. Please try again shortly.' })
  }
  const invalidCards = requestedCards.filter((_, index) => !lookup.cards[index])
  if (invalidCards.length > 0) {
    throw createError({
      statusCode: 400,
      statusMessage: setCode
        ? `Unknown card names for set ${setCode}: ${invalidCards.join(', ')}`
        : `Unknown card names: ${invalidCards.join(', ')}`,
    })
  }

  return normalizeCardNames(
    requestedCards.map((card, index) => lookup.cards[index]?.name ?? card),
  )
}

export async function validateAndCanonicalizeOptionalCards(cards: string[] | string | undefined, setCode?: string) {
  const requestedCards = normalizeCardNames(parseCardListInput(cards))
  if (requestedCards.length === 0) return []

  const lookup = await resolveCatalogCards(requestedCards.map(name => ({ name, setCode })), true)
  if (lookup.pending.some(Boolean)) {
    throw createError({ statusCode: 503, statusMessage: 'Card lookup is still pending. Please try again shortly.' })
  }
  const invalidCards = requestedCards.filter((_, index) => !lookup.cards[index])
  if (invalidCards.length > 0) {
    throw createError({
      statusCode: 400,
      statusMessage: setCode
        ? `Unknown card names for set ${setCode}: ${invalidCards.join(', ')}`
        : `Unknown card names: ${invalidCards.join(', ')}`,
    })
  }

  return normalizeCardNames(
    requestedCards.map((card, index) => lookup.cards[index]?.name ?? card),
  )
}

export function parsePurchaseDate(value: string | Date | undefined) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value

  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) {
    throw createError({ statusCode: 400, statusMessage: 'Purchase date is required' })
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T12:00:00.000Z`)
  }

  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) {
    throw createError({ statusCode: 400, statusMessage: 'Purchase date is invalid' })
  }

  return parsed
}

export function normalizeEuroPrice(value: unknown) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw createError({ statusCode: 400, statusMessage: 'Price in euro must be a valid non-negative number' })
  }

  return Math.round(parsed * 100) / 100
}

export function normalizeCardPrintings(value: unknown, cards: string[]): LoosterCardPrinting[] {
  if (!Array.isArray(value)) return []

  const knownCards = new Set(cards.map((card) => card.toLowerCase()))
  const printings = new Map<string, LoosterCardPrinting>()
  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object') continue
    const entry = candidate as Partial<LoosterCardPrinting>
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    const scryfallUrl = typeof entry.scryfallUrl === 'string' ? entry.scryfallUrl.trim() : ''
    const setCode = typeof entry.setCode === 'string' ? entry.setCode.trim().toLowerCase() : ''
    if (!name || !knownCards.has(name.toLowerCase()) || !/^https:\/\/scryfall\.com\/card\//.test(scryfallUrl)) continue
    printings.set(name.toLowerCase(), { name, scryfallUrl, setCode })
  }

  return [...printings.values()]
}

export function flattenPlayerPurchases(
  playerName: string,
  purchases: Array<(IPlayerPurchase & { _id?: { toString(): string } | string }) | null | undefined>,
): LoosterPurchaseRecord[] {
  return purchases
    .filter((purchase): purchase is IPlayerPurchase & { _id?: { toString(): string } | string } => Boolean(purchase))
    .map((purchase) => ({
      id: typeof purchase._id === 'string' ? purchase._id : purchase._id?.toString() ?? '',
      playerName,
      name: purchase.name ?? 'Looster',
      type: purchase.type ?? 'looster',
      cost: Number(purchase.cost ?? 0),
      set: purchase.set ?? '',
      set_name: purchase.set_name ?? '',
      cards: Array.isArray(purchase.cards) ? purchase.cards.filter(Boolean) : [],
      cardPrintings: Array.isArray(purchase.cardPrintings)
        ? purchase.cardPrintings
          .filter((printing) => printing?.name && printing?.scryfallUrl)
          .map((printing) => ({
            name: printing.name,
            scryfallUrl: printing.scryfallUrl,
            setCode: printing.setCode ?? '',
          }))
        : [],
      date: formatPurchaseDate(purchase.date ?? purchase.createdAt ?? null),
      priceEuro: Number(purchase.priceEuro ?? 0),
      ...(purchase.returnRequest?.status ? { returnRequest: formatReturnRequest(purchase.returnRequest) } : {}),
      ...(purchase.witness?.status ? { witness: formatWitness(purchase.witness) } : {}),
      createdAt: purchase.createdAt ? new Date(purchase.createdAt).toISOString() : undefined,
      updatedAt: purchase.updatedAt ? new Date(purchase.updatedAt).toISOString() : undefined,
    }))
}

function formatWitness(witness: IPurchaseWitness): LoosterWitness {
  const iso = (value: Date | string | undefined) => (value ? new Date(value).toISOString() : undefined)
  return {
    player: witness.player,
    status: witness.status,
    requestedAt: iso(witness.requestedAt) ?? '',
    ...(witness.decidedAt ? { decidedAt: iso(witness.decidedAt) } : {}),
    ...(witness.decidedBy ? { decidedBy: witness.decidedBy } : {}),
  }
}

function formatReturnRequest(request: IPurchaseReturnRequest): PurchaseReturnRequest {
  const iso = (value: Date | string | undefined) => (value ? new Date(value).toISOString() : undefined)
  return {
    status: request.status,
    requestedAt: iso(request.requestedAt) ?? '',
    ...(request.decidedAt ? { decidedAt: iso(request.decidedAt) } : {}),
    ...(request.decidedBy ? { decidedBy: request.decidedBy } : {}),
    ...(request.note ? { note: request.note } : {}),
  }
}
