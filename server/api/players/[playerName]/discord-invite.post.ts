import { randomUUID } from 'node:crypto'
import { Notification } from '../../../models/Notification'
import { Player } from '../../../models/Player'
import { Settings } from '../../../models/Settings'
import { connectToDatabase } from '../../../utils/mongoose'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/** Sends a player a missive with the link to the league's Discord server (/admin/discord). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const recipientKey = normalizeDeckIdentityKey(getRouterParam(event, 'playerName', { decode: true }) ?? '')
  if (recipientKey === session.userKey) throw createError({ statusCode: 400, statusMessage: 'Choose another player to invite.' })

  await connectToDatabase()
  const [player, settings] = await Promise.all([
    Player.exists({ nameKey: recipientKey }),
    Settings.findOne({ key: 'league' }).select('discord').lean(),
  ])
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found.' })
  const link = settings?.discord?.url
  if (!link) throw createError({ statusCode: 409, statusMessage: 'No admin has set a Discord link yet.' })

  // One open invitation per inviter: asking again while it is unread sends nothing new.
  const open = await Notification.exists({
    recipientKey, type: 'discord.invited', readAt: null, link, players: session.user,
  })
  if (open) throw createError({ statusCode: 409, statusMessage: 'Your last invitation is still among their missives.' })

  await Notification.create({
    recipientKey,
    sourceEventId: `discord-invite:${randomUUID()}`,
    type: 'discord.invited',
    title: 'Join us on Discord',
    message: `${session.user} invites you to the league's Discord server.`,
    link,
    players: [session.user],
    createdAt: new Date(),
  })
  return { ok: true }
})
