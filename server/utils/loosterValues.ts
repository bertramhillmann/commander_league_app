import mongoose from 'mongoose'
import { Player } from '../models/Player'
import { cardPricesInCents } from './cardPrices'
import { loosterCardPrinting } from './cardpoolCards'
import { isFreeBasicLand } from '~/utils/cardpool'
import { isLoosterPending } from '~/utils/loosterWitness'
import type { LoosterCardPrinting } from '~/utils/loosterPurchases'

/** A set's Looster average is shown once this many Loosters of it were opened. */
export const LOOSTER_VALUE_MIN_OPENED = 3
/**
 * Loosters with fewer cards listed count as not fully entered yet (a Play Booster holds 14),
 * so they stay out of the average.
 */
export const LOOSTER_VALUE_MIN_CARDS = 10

type LoosterLike = { cards?: string[], cardPrintings?: LoosterCardPrinting[], set?: string }

/**
 * A Looster's pull value in cents: its cards (without basic lands) at today's market prices.
 * null while not one of its cards has a price (the catalog has no prices yet).
 */
export async function loosterPullValueInCents(purchase: LoosterLike): Promise<number | null> {
  const printings = purchase.cardPrintings ?? []
  const cards = (purchase.cards ?? []).filter((name) => !isFreeBasicLand(name))
    .map((name) => ({ name, printing: loosterCardPrinting(name, printings, purchase.set ?? '') }))
  const prices = await cardPricesInCents(cards)
  if (!prices.some((price) => price !== null)) return null
  return prices.reduce<number>((sum, price) => sum + (price ?? 0), 0)
}

/**
 * Saves a Looster's pull value (pullValueCents) at today's prices. Call it whenever the
 * Looster's cards change. It never throws: a failed price lookup only leaves the value out.
 */
export async function saveLoosterPullValue(purchaseId: string | mongoose.Types.ObjectId) {
  try {
    const id = new mongoose.Types.ObjectId(String(purchaseId))
    const player = await Player.findOne({ 'purchases._id': id }, { 'purchases.$': 1 }).lean()
    const purchase = player?.purchases?.[0]
    if (!purchase || purchase.type !== 'looster') return
    const cards = purchase.cards ?? []
    const valueCents = await loosterPullValueInCents(purchase)
    if (valueCents === null) return
    // Only for the cards it was worked out for: a change meanwhile saves its own value.
    await Player.updateOne(
      { purchases: { $elemMatch: { _id: id, cards } } },
      { $set: { 'purchases.$.pullValueCents': valueCents } },
      { timestamps: false },
    )
  } catch (error: any) {
    console.warn('[Looster value] Could not save a pull value', error?.message)
  }
}

export interface LoosterSetValue {
  averageCents: number
  opened: number
}

/**
 * The average pull value of each set's Loosters, by upper-case set code: only sets with
 * LOOSTER_VALUE_MIN_OPENED opened (confirmed, LOOSTER_VALUE_MIN_CARDS cards listed) Loosters.
 * Loosters opened before values were saved get theirs now, at today's prices.
 */
export async function loosterSetValues(): Promise<Record<string, LoosterSetValue>> {
  const rows = await Player.aggregate<{
    _id: mongoose.Types.ObjectId
    set?: string
    cards?: string[]
    witness?: { status?: string }
    pullValueCents?: number
  }>([
    { $unwind: '$purchases' },
    { $match: { 'purchases.type': 'looster', 'purchases.set': { $nin: ['', null] } } },
    { $replaceRoot: { newRoot: '$purchases' } },
    { $project: { set: 1, cards: 1, witness: 1, pullValueCents: 1 } },
  ])
  const opened = rows.filter((row) => (row.cards?.length ?? 0) >= LOOSTER_VALUE_MIN_CARDS && !isLoosterPending(row as Parameters<typeof isLoosterPending>[0]))

  for (const row of opened.filter((entry) => typeof entry.pullValueCents !== 'number')) {
    await saveLoosterPullValue(row._id)
    const saved = await Player.findOne({ 'purchases._id': row._id }, { 'purchases.$': 1 }).lean()
    const value = saved?.purchases?.[0]?.pullValueCents
    if (typeof value === 'number') row.pullValueCents = value
  }

  const bySet = new Map<string, number[]>()
  for (const row of opened) {
    if (typeof row.pullValueCents !== 'number') continue
    const set = row.set!.trim().toUpperCase()
    bySet.set(set, [...(bySet.get(set) ?? []), row.pullValueCents])
  }
  return Object.fromEntries([...bySet]
    .filter(([, values]) => values.length >= LOOSTER_VALUE_MIN_OPENED)
    .map(([set, values]) => [set, {
      averageCents: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length),
      opened: values.length,
    }]))
}
