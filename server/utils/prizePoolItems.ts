import type { H3Event } from 'h3'
import { createError, getRouterParam, readBody } from 'h3'
import mongoose from 'mongoose'
import { Player } from '../models/Player'
import { connectToDatabase } from './mongoose'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { MAX_PRIZE_POOL_ITEM_CENTS, normalizePrizePoolLanguage, type PrizePoolItemRecord, type PrizePoolShare } from '~/utils/prizePoolItems'

export function serializePrizePoolItem(item: any): PrizePoolItemRecord {
  const itemDate = item.date ?? item.createdAt
  return {
    id: String(item._id),
    playerName: String(item.playerName ?? ''),
    description: String(item.description ?? ''),
    priceEuro: Number(item.priceEuro ?? 0),
    language: normalizePrizePoolLanguage(item.language),
    date: itemDate instanceof Date ? itemDate.toISOString().slice(0, 10) : String(itemDate ?? '').slice(0, 10),
    createdAt: item.createdAt instanceof Date ? item.createdAt.toISOString() : String(item.createdAt ?? ''),
    ...(item.shares?.length
      ? { shares: item.shares.map((share: PrizePoolShare) => ({ playerName: share.playerName, amountEuro: share.amountEuro })) }
      : {}),
  }
}

export function prizePoolItemIdParam(event: H3Event) {
  const itemId = getRouterParam(event, 'itemId') ?? ''
  if (!mongoose.isValidObjectId(itemId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid prize-pool item.' })
  }
  return itemId
}

const refuse = (statusMessage: string) => createError({ statusCode: 400, statusMessage })
const toCents = (value: unknown) => Math.round(Number(value) * 100)

/**
 * The item an admin sent, checked: { playerName, description, priceEuro, language, date }, and for one
 * several players contributed together `shares` in place of playerName.
 */
export async function readPrizePoolItem(event: H3Event) {
  const body = await readBody<{
    playerName?: unknown, description?: unknown, priceEuro?: unknown, language?: unknown, date?: unknown, shares?: unknown
  }>(event).catch(() => null)
  const description = typeof body?.description === 'string' ? body.description.trim() : ''
  const priceCents = toCents(body?.priceEuro)
  const dateText = String(body?.date ?? '')
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateText) ? new Date(`${dateText}T00:00:00.000Z`) : null

  const shares = Array.isArray(body?.shares) && body.shares.length
    ? body.shares.map((share) => ({ playerName: String(share?.playerName ?? '').trim(), cents: toCents(share?.amountEuro) }))
    : [{ playerName: typeof body?.playerName === 'string' ? body.playerName.trim() : '', cents: priceCents }]

  if (shares.some((share) => !share.playerName) || !description || description.length > 200 || !Number.isSafeInteger(priceCents) || priceCents <= 0
    || !date || Number.isNaN(date.getTime())) {
    throw refuse('Player, date, description, and a positive price are required.')
  }
  if (priceCents > MAX_PRIZE_POOL_ITEM_CENTS) throw refuse('One item may cost at most 199.99 €.')
  if (body?.language !== undefined && body.language !== 'en' && body.language !== 'de') throw refuse('The language is English or German.')
  const keys = shares.map((share) => normalizeDeckIdentityKey(share.playerName))
  if (new Set(keys).size !== keys.length) throw refuse('Name every player only once.')
  if (shares.some((share) => !Number.isSafeInteger(share.cents) || share.cents < 0)
    || shares.reduce((sum, share) => sum + share.cents, 0) !== priceCents) {
    throw refuse('The shares have to add up to the price.')
  }

  await connectToDatabase()
  const players = await Player.find({ nameKey: { $in: keys } }).select('name nameKey').lean()
  const nameByKey = new Map(players.map((player) => [player.nameKey, player.name]))
  if (keys.some((key) => !nameByKey.has(key))) throw refuse('The selected player does not exist.')

  const named: PrizePoolShare[] = shares.map((share, index) => ({ playerName: nameByKey.get(keys[index]!)!, amountEuro: share.cents / 100 }))
  return {
    playerName: named[0]!.playerName,
    description,
    priceEuro: priceCents / 100,
    language: normalizePrizePoolLanguage(body?.language),
    date,
    shares: named.length > 1 ? named : undefined,
  }
}
