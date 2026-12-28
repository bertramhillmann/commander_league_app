import { createError } from 'h3'
import { PrizePoolCalc } from '../models/PrizePoolCalc'
import { connectToDatabase } from './mongoose'
import type { PrizePoolAdminState } from '~/utils/prizePoolAdmin'
import { DEFAULT_PRIZE_POOL_RULES } from '~/utils/prizePoolCalc'

const KEY = 'league'

function toState(doc: Partial<PrizePoolAdminState> | null): PrizePoolAdminState {
  return {
    rules: { ...DEFAULT_PRIZE_POOL_RULES, ...doc?.rules },
    valuationDate: doc?.valuationDate ?? '',
    // "Not qualified" is no status any more: the rules know no qualification.
    players: (doc?.players ?? []).map((entry) => (entry.status === 'waived' ? entry : { ...entry, status: 'active' })),
    prices: doc?.prices ?? [],
    ceremony: doc?.ceremony ?? null,
  }
}

export async function loadPrizePoolCalc(): Promise<PrizePoolAdminState> {
  await connectToDatabase()
  return toState(await PrizePoolCalc.findOne({ key: KEY }).lean())
}

/**
 * Changes the document: `change` gets its present state and returns what is different.
 * When another admin was faster it is asked again with the new state, so no change is lost
 * and no move of the prize-giving is made twice.
 */
export async function changePrizePoolCalc(
  change: (state: PrizePoolAdminState) => Partial<PrizePoolAdminState>,
): Promise<PrizePoolAdminState> {
  await connectToDatabase()
  for (let attempt = 0; attempt < 8; attempt++) {
    const doc = await PrizePoolCalc.findOne({ key: KEY }).lean()
    const $set = change(toState(doc))
    if (!Object.keys($set).length) return toState(doc)
    if (!doc) {
      // Creates it for the next round; another request may have done so at the same time.
      await PrizePoolCalc.updateOne({ key: KEY }, { $setOnInsert: { revision: 0 } }, { upsert: true }).catch((error) => {
        if (error?.code !== 11000) throw error
      })
      continue
    }
    const updated = await PrizePoolCalc.findOneAndUpdate(
      { key: KEY, revision: doc.revision },
      { $set, $inc: { revision: 1 } },
      { new: true },
    ).lean()
    if (updated) return toState(updated)
  }
  throw createError({ statusCode: 409, statusMessage: 'Another admin is changing the prize pool. Please try again.' })
}

export function assertNoCeremony(state: PrizePoolAdminState) {
  if (state.ceremony) {
    throw createError({ statusCode: 409, statusMessage: 'The prize-giving has begun: prices, ranks and rules are fixed.' })
  }
}
