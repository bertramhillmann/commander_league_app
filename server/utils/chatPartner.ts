import type { H3Event } from 'h3'
import { Player } from '../models/Player'
import { connectToDatabase } from './mongoose'
import { requirePlayerSession } from './playerAuth'
import { buildPlayerLookup, ensurePlayerExists } from './playerData'

/** The signed-in player and the one they are writing to (`name`, from the request). */
export async function requireChatPartner(event: H3Event, name: unknown) {
  const session = requirePlayerSession(event)
  const toName = typeof name === 'string' ? name.trim() : ''
  if (!toName) throw createError({ statusCode: 400, statusMessage: 'to is required' })
  await connectToDatabase()
  const other = await Player.findOne(buildPlayerLookup(toName).query).select('name nameKey').lean()
  if (!other?.nameKey) throw createError({ statusCode: 404, statusMessage: 'Player not found' })
  const me = await ensurePlayerExists(session.user)
  if (me.nameKey === other.nameKey) throw createError({ statusCode: 400, statusMessage: 'That is you' })
  return { me: { name: me.name, nameKey: me.nameKey }, other: { name: other.name, nameKey: other.nameKey } }
}
