import { Notification } from '../models/Notification'
import { Player } from '../models/Player'
import { connectToDatabase } from './mongoose'
import { OPEN_LOBBY_SIZE } from '~/utils/play'

// Closing and reopening a lobby does not tell everyone again within this time.
const REPEAT_MS = 15 * 60_000
const sentAt = new Map<string, number>()

/**
 * Tells every player who allows open lobbies (push preference openLobbies, off unless they turn
 * it on) that `host` opened one: a missive, which goes to their phone too (pushMissive).
 * `busy`: players in a pod or a game right now, who are left out. Never throws.
 */
export async function notifyOpenLobby(host: { key: string, name: string }, lobbyId: string, busy: Set<string>): Promise<void> {
  const now = Date.now()
  if (now - (sentAt.get(host.key) ?? 0) < REPEAT_MS) return
  sentAt.set(host.key, now)
  for (const [key, at] of sentAt) {
    if (now - at >= REPEAT_MS) sentAt.delete(key)
  }

  try {
    await connectToDatabase()
    const recipients = await Player.find({
      'pushPreferences.openLobbies': true,
      nameKey: { $nin: [host.key, ...busy] },
      dormant: { $ne: true },
    }).select('nameKey').lean()

    await Promise.all(recipients.map(({ nameKey }) => Notification.create({
      recipientKey: nameKey,
      sourceEventId: `open-lobby:${lobbyId}`,
      type: 'play.open-lobby',
      title: `${host.name} opened a lobby`,
      message: `Anyone can join, up to ${OPEN_LOBBY_SIZE} players. Open Play to take a seat while it lasts.`,
      players: [host.name],
      createdAt: new Date(),
    }).catch((error) => {
      if (error?.code !== 11000) console.warn('[Open lobby] Could not notify a player', error?.message)
    })))
  } catch (error: any) {
    console.warn('[Open lobby] Could not send open lobby alerts', error?.message)
  }
}
