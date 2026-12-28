import { PrizePoolItem } from '../../models/PrizePoolItem'
import { requireAdminSession } from '../../utils/playerAuth'
import { prizePoolItemIdParam, readPrizePoolItem, serializePrizePoolItem } from '../../utils/prizePoolItems'

/** An admin corrects an item: the same fields as when it was added. */
export default defineEventHandler(async (event) => {
  requireAdminSession(event)
  const itemId = prizePoolItemIdParam(event)
  const { shares, ...fields } = await readPrizePoolItem(event)
  const item = await PrizePoolItem.findByIdAndUpdate(
    itemId,
    shares ? { $set: { ...fields, shares } } : { $set: fields, $unset: { shares: '' } },
    { new: true },
  ).lean()
  if (!item) throw createError({ statusCode: 404, statusMessage: 'Prize-pool item not found.' })
  return { ok: true, item: serializePrizePoolItem(item) }
})
