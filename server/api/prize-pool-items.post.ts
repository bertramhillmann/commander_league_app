import { PrizePoolItem } from '../models/PrizePoolItem'
import { requireAdminSession } from '../utils/playerAuth'
import { readPrizePoolItem, serializePrizePoolItem } from '../utils/prizePoolItems'

export default defineEventHandler(async (event) => {
  requireAdminSession(event)
  const item = await PrizePoolItem.create(await readPrizePoolItem(event))
  return { ok: true, item: serializePrizePoolItem(item) }
})
