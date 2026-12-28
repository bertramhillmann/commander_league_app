import { Settings } from '../../models/Settings'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requireAdminSession } from '../../utils/playerAuth'
import { parseShopCards, parseShopPrice, storedShopCards } from '../../utils/shopCards'
import { countLeaguePlayers } from '../../utils/loosterCost'
import { calcAutoLoosterCost } from '~/utils/loosterPoints'
import { normalizeDateInput, type ShopRelease } from '~/utils/leagueSettings'
import type { AdminShopSettings } from '~/utils/shopOptions'

/** Saves the admin page "Shop": prices, when the commander slots go on sale, and the single cards. */
export default defineEventHandler(async (event): Promise<AdminShopSettings> => {
  noStore(event)
  requireAdminSession(event)
  const body = await readBody<Partial<AdminShopSettings>>(event).catch(() => null)

  const autoLoosterCost = body?.shop?.autoLoosterCost === true
  await connectToDatabase()
  const playerCount = await countLeaguePlayers()
  // An automatic price is stored too, as the price to fall back on: players always pay
  // the one for the current number of players (server/utils/loosterCost.ts).
  const autoCost = autoLoosterCost ? calcAutoLoosterCost(playerCount).cost : null

  const shop: AdminShopSettings['shop'] = {
    loosterCost: autoCost ?? parseShopPrice(body?.shop?.loosterCost, 'a Looster'),
    autoLoosterCost,
    loosterPrizePoolShare: parsePercent(body?.shop?.loosterPrizePoolShare),
    commanderSlot2Cost: parseShopPrice(body?.shop?.commanderSlot2Cost, 'the second slot'),
    commanderSlot3Cost: parseShopPrice(body?.shop?.commanderSlot3Cost, 'the third slot'),
    commanderSlot2Release: parseRelease(body?.shop?.commanderSlot2Release, 'the second slot'),
    commanderSlot3Release: parseRelease(body?.shop?.commanderSlot3Release, 'the third slot'),
    standardSetsOnly: body?.shop?.standardSetsOnly === true,
  }

  const stored = await Settings.findOne({ key: 'league' }).select('shopCards').lean()
  const cards = await parseShopCards(body?.cards, storedShopCards(stored))

  await Settings.updateOne({ key: 'league' }, { $set: { key: 'league', shop, shopCards: cards } }, { upsert: true })
  return { shop, cards, playerCount }
})

function parsePercent(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    throw createError({ statusCode: 400, statusMessage: 'The prize pool share of a Looster must be between 0 and 100 %.' })
  }
  return Math.round(value * 100) / 100
}

function parseRelease(value: Partial<ShopRelease> | undefined, what: string): ShopRelease {
  const season = value?.season
  const date = normalizeDateInput(value?.date)
  if (value?.date && !date) throw createError({ statusCode: 400, statusMessage: `The release date of ${what} is not a date.` })
  if (typeof season !== 'number' || !Number.isInteger(season) || season < 1) {
    throw createError({ statusCode: 400, statusMessage: `Choose when ${what} goes on sale.` })
  }
  return { season, date }
}
