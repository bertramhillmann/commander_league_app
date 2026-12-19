import { Player } from '../../models/Player'
import { ShopReturn } from '../../models/ShopReturn'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requireAdminSession } from '../../utils/playerAuth'
import { formatShopReturn, purchaseReturnBlocker } from '../../utils/shopReturns'

const DECIDED_LIMIT = 50

/**
 * Return requests for admins: every open one (oldest first, with what keeps it
 * from being confirmed now, if anything), then the latest decided ones.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  requireAdminSession(event)
  await connectToDatabase()

  const [open, decided] = await Promise.all([
    ShopReturn.find({ status: { $in: ['pending', 'processing'] } }).sort({ requestedAt: 1, _id: 1 }).lean(),
    ShopReturn.find({ status: { $in: ['confirmed', 'denied'] } }).sort({ decidedAt: -1, _id: -1 }).limit(DECIDED_LIMIT).lean(),
  ])

  const players = open.length
    ? await Player.find({ name: { $in: [...new Set(open.map((doc) => doc.player))] } }).select('name nameKey purchases').lean()
    : []
  const byName = new Map(players.map((player) => [player.name, player]))

  const pending = await Promise.all(open.map(async (doc) => {
    const player = byName.get(doc.player)
    const purchase = player?.purchases?.find((entry: any) => String(entry._id) === doc.purchaseId)
    const blocker = !player || !purchase
      ? 'This purchase is not in the shop history any more.'
      : await purchaseReturnBlocker(player, purchase as any)
    return formatShopReturn(doc, blocker)
  }))

  return { pending, decided: decided.map((doc) => formatShopReturn(doc)) }
})
