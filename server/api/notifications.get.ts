import { Notification } from '../models/Notification'
import { connectToDatabase } from '../utils/mongoose'
import { getPlayerSession } from '../utils/playerAuth'
import { formatNotification } from '../utils/notifications'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

export default defineEventHandler(async event => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  setResponseHeader(event, 'Cache-Control', 'private, no-store')

  await connectToDatabase()
  const records = await Notification.find({
    recipientKey: normalizeDeckIdentityKey(session.user),
    readAt: null,
  }).sort({ createdAt: -1, _id: -1 }).limit(50).lean()
  return records.map(formatNotification)
})
