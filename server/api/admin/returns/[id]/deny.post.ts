import { connectToDatabase } from '../../../../utils/mongoose'
import { requireAdminSession } from '../../../../utils/playerAuth'
import { denyShopReturn, readReturnNote } from '../../../../utils/shopReturns'

/** An admin denies a return, optionally saying why (`note`): the purchase stays as it is. */
export default defineEventHandler(async (event) => {
  const session = requireAdminSession(event)
  const id = (getRouterParam(event, 'id') ?? '').trim()
  const body = await readBody<{ note?: unknown }>(event).catch(() => null)
  await connectToDatabase()
  return { ok: true, entry: await denyShopReturn(id, session.user, readReturnNote(body?.note)) }
})
