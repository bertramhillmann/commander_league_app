import type { H3Event } from 'h3'
import { connectToDatabase } from './mongoose'
import { requirePlayerSession } from './playerAuth'
import { findPlayerPair } from './playerData'

/** The signed-in player and the one they are writing to (`name`, from the request). */
export async function requireChatPartner(event: H3Event, name: unknown) {
  const session = requirePlayerSession(event)
  const toName = typeof name === 'string' ? name.trim() : ''
  if (!toName) throw createError({ statusCode: 400, statusMessage: 'to is required' })
  await connectToDatabase()
  return await findPlayerPair(session.user, toName, 'That is you')
}
