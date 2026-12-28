import { connectToDatabase } from '../../../../utils/mongoose'
import { requireAdminSession } from '../../../../utils/playerAuth'
import { confirmShopReturn } from '../../../../utils/shopReturns'

/** An admin confirms a return: the player gets the L-Points back, and what the purchase brought goes. */
export default defineEventHandler(async (event) => {
  const session = requireAdminSession(event)
  const id = (getRouterParam(event, 'id') ?? '').trim()
  await connectToDatabase()
  return { ok: true, entry: await confirmShopReturn(id, session.user) }
})
