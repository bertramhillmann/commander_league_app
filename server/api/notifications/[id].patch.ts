import { Notification } from '../../models/Notification'
import { connectToDatabase } from '../../utils/mongoose'
import { getPlayerSession } from '../../utils/playerAuth'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

export default defineEventHandler(async event => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  const id = getRouterParam(event, 'id')
  if (!id || !/^[a-f0-9]{24}$/i.test(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid notification ID' })
  }

  await connectToDatabase()
  const result = await Notification.updateOne(
    { _id: id, recipientKey: normalizeDeckIdentityKey(session.user) },
    { $set: { readAt: new Date() } },
  )
  if (!result.matchedCount) throw createError({ statusCode: 404, statusMessage: 'Notification not found' })
  return { ok: true }
})
