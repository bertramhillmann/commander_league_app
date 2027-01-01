import { connectToDatabase } from '../utils/mongoose'
import { getPlayerSession } from '../utils/playerAuth'
import { loadRecentEarnedLoosterPoints, loosterPointBalance } from '../utils/loosterBalance'
import { resolveLoosterCost } from '../utils/loosterCost'
import { findLoosterDebt } from '../utils/prizePoolDebt'
import { noteLPointBalance } from '../utils/krabs'
import { noteNothingLeft } from '../utils/nothing'
import { Player } from '../models/Player'
import { Settings } from '../models/Settings'
import { getShopItemByType, isShopReleased } from '~/utils/shopOptions'

// The signed-in player's L-Point balance: what they can still spend or put into a trade.
// Beside it, how many Loosters they could open now (the top menu shows them while there are any).
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  await connectToDatabase()
  const [balance, settingsDoc, player] = await Promise.all([
    loadRecentEarnedLoosterPoints().then((earned) => loosterPointBalance(session.userKey, earned)),
    Settings.findOne({ key: 'league' }).lean(),
    Player.findOne({ nameKey: session.userKey }).select('name dormant').lean(),
  ])
  // 3000 unspent may unlock Krabs (server/utils/krabs).
  if (player) noteLPointBalance({ name: player.name, nameKey: session.userKey }, balance)
  // Nothing left at all: ONE WITH NOTHING (server/utils/nothing).
  if (player) noteNothingLeft({ name: player.name, nameKey: session.userKey }, balance)
  return { balance, loosters: await openableLoosters(balance, settingsDoc, player) }
})

/**
 * Loosters the player can afford and may open now, as the shop lets them: none while the
 * Looster is not on sale yet, while they owe the prize pool from before a season change,
 * or while they are dormant (not in the current league).
 */
async function openableLoosters(
  balance: number,
  settingsDoc: Parameters<typeof getShopItemByType>[1],
  player: { name: string, dormant?: boolean } | null,
) {
  if (!player || player.dormant) return 0
  const cost = await resolveLoosterCost(settingsDoc?.shop)
  if (!(cost > 0) || balance < cost) return 0
  const looster = getShopItemByType('looster', settingsDoc, cost)
  if (!looster || !isShopReleased(looster.release, settingsDoc)) return 0
  if (await findLoosterDebt(player.name, settingsDoc)) return 0
  // L-Points carry three decimals: a balance of exactly n prices is n Loosters.
  return Math.floor((balance + 1e-6) / cost)
}
