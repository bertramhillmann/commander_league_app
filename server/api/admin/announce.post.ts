import { randomUUID } from 'node:crypto'
import { Notification } from '../../models/Notification'
import { Player } from '../../models/Player'
import { connectToDatabase } from '../../utils/mongoose'
import { requireAdminSession } from '../../utils/playerAuth'
import { normalizeChatText } from '~/utils/chat'

/** "@announce: …" in a chat: a missive to every player of the current league but the admin who writes it. { text } */
export default defineEventHandler(async (event) => {
  const session = requireAdminSession(event)
  const body = await readBody<{ text?: unknown }>(event).catch(() => null)
  const message = normalizeChatText(body?.text)
  if (!message) throw createError({ statusCode: 400, statusMessage: 'The announcement is empty' })

  await connectToDatabase()
  const players = await Player.find({ dormant: { $ne: true }, nameKey: { $nin: [null, '', session.userKey] } }).select('nameKey').lean()
  const sourceEventId = `announcement:${randomUUID()}`
  const createdAt = new Date()
  // The notifications plugin pushes each insert to the player's open sockets.
  await Notification.insertMany(players.map(({ nameKey }) => ({
    recipientKey: nameKey, sourceEventId, type: 'announcement', title: `Announcement by ${session.user}`, message, players: [session.user], createdAt,
  })))
  return { sent: players.length }
})
