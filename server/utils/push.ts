import type { H3Event } from 'h3'
import type { Types } from 'mongoose'
import { Notification, type INotification } from '../models/Notification'
import { Player } from '../models/Player'
import { PushDevice } from '../models/PushDevice'
import { isPushConfigured, sendFirebaseMessage, type FirebaseMessage } from './firebase'
import { connectToDatabase } from './mongoose'
import { listDisplayNames } from './playerAccounts'
import { liveSessionHashes } from './playerAuth'
import { pushToBrowsers } from './webPush'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { replacePlayerNames } from '~/utils/displayNames'
import { PLAY_PATH, PUSH_CATEGORY_OF, PUSH_CHANNELS, pushChannelOf, resolvePushPreferences } from '~/utils/missives'

/** The Firebase registration token in a request's body. */
export async function readPushToken(event: H3Event) {
  const body = await readBody<{ token?: unknown }>(event).catch(() => null)
  const token = typeof body?.token === 'string' ? body.token.trim() : ''
  if (!/^[\w:.-]{20,4096}$/.test(token)) throw createError({ statusCode: 400, statusMessage: 'Invalid device token.' })
  return token
}

/** Sends to every phone the player is still signed in on. Returns how many took it. */
export async function pushToPlayer(playerKey: string, message: Omit<FirebaseMessage, 'token'>) {
  const devices = await PushDevice.find({ playerKey }).lean()
  if (!devices.length) return 0
  const live = await liveSessionHashes(playerKey, devices.map((device) => device.sessionHash))

  const results = await Promise.all(devices.map(async ({ token, sessionHash }) => {
    try {
      if (live.has(sessionHash) && await sendFirebaseMessage({ ...message, token }) === 'sent') return true
      // With the session, so a phone that signed in again meanwhile stays registered.
      await PushDevice.deleteOne({ token, sessionHash })
    } catch (error) {
      console.warn('[Push] Could not send', (error as Error)?.message)
    }
    return false
  }))
  return results.filter(Boolean).length
}

/** Puts display names into a text that mentions these players by internal name. */
async function displayNameWriter(players: string[] | undefined) {
  const names = players?.length
    ? new Map((await listDisplayNames()).map((entry) => [normalizeDeckIdentityKey(entry.name), entry.displayName]))
    : new Map<string, string>()
  return (text: string) => replacePlayerNames(text, players, (name) => names.get(normalizeDeckIdentityKey(name)) || name)
}

/** Sends a new missive to the recipient's phones, if they allow its category. */
export async function pushMissive(missive: INotification & { _id: Types.ObjectId }) {
  if (!isPushConfigured()) return
  const category = PUSH_CATEGORY_OF[missive.type]
  const player = await Player.findOne({ nameKey: missive.recipientKey }).select('pushPreferences').lean()
  if (!category || !resolvePushPreferences(player?.pushPreferences)[category]) return
  if (!await PushDevice.exists({ playerKey: missive.recipientKey })) return

  // Every app instance sees the missive; the first to mark it sends it.
  const claimed = await Notification.updateOne(
    { _id: missive._id, pushedAt: { $exists: false } },
    { $set: { pushedAt: new Date() } },
  )
  if (!claimed.modifiedCount) return

  const shown = await displayNameWriter(missive.players)
  const id = missive._id.toString()
  const channel = pushChannelOf(missive.type)

  await pushToPlayer(missive.recipientKey, {
    notification: { title: shown(missive.title), body: shown(missive.message) },
    data: { missiveId: id, missiveType: missive.type, ...(missive.tradeId ? { tradeId: missive.tradeId } : {}) },
    android: {
      priority: channel === PUSH_CHANNELS.quiet ? 'NORMAL' : 'HIGH',
      // A phone that was off for longer does not get old news; an open lobby is gone sooner.
      ttl: missive.type === 'play.open-lobby' ? `${INVITATION_TTL_S}s` : '86400s',
      notification: { channel_id: channel, tag: id },
    },
  })
}

// An unanswered pod closes after half an hour (POD_TTL in play-socket); a later notification would lead nowhere.
const INVITATION_TTL_S = 30 * 60
// Withdrawing and repeating an invitation does not ring the phone again within this time.
const INVITATION_REPEAT_MS = 60_000
const invitationsSent = new Map<string, number>()

/**
 * Tells a player who is away about a pod invitation: on the phones with the app and in the
 * browsers that allow notifications. The invitation itself waits in the app.
 */
export async function pushInvitation(playerKey: string, inviter: string) {
  const now = Date.now()
  const pair = `${playerKey}\n${normalizeDeckIdentityKey(inviter)}`
  if (now - (invitationsSent.get(pair) ?? 0) < INVITATION_REPEAT_MS) return
  invitationsSent.set(pair, now)

  await connectToDatabase()
  const player = await Player.findOne({ nameKey: playerKey }).select('pushPreferences').lean()
  if (!resolvePushPreferences(player?.pushPreferences).invitations) return

  const shown = await displayNameWriter([inviter])
  const title = shown(`${inviter} invites you to play`)
  const body = 'Accept to choose your commander and ready up.'
  const tag = 'play-invitation'
  await Promise.all([
    isPushConfigured() && pushToPlayer(playerKey, {
      notification: { title, body },
      data: { page: PLAY_PATH },
      android: { priority: 'HIGH', ttl: `${INVITATION_TTL_S}s`, notification: { channel_id: PUSH_CHANNELS.default, tag } },
    }),
    pushToBrowsers(playerKey, { title, body, tag, path: PLAY_PATH }, INVITATION_TTL_S),
  ])
}
