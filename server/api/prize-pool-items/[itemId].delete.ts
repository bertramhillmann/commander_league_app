import { PrizePoolItem } from '../../models/PrizePoolItem'
import { connectToDatabase } from '../../utils/mongoose'
import { requireAdminSession } from '../../utils/playerAuth'
import { prizePoolItemIdParam } from '../../utils/prizePoolItems'

export default defineEventHandler(async (event) => {
  requireAdminSession(event)
  const itemId = prizePoolItemIdParam(event)

  await connectToDatabase()
  const deleted = await PrizePoolItem.findByIdAndDelete(itemId)
  if (!deleted) throw createError({ statusCode: 404, statusMessage: 'Prize-pool item not found.' })
  return { ok: true }
})
