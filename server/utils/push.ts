import type { H3Event } from 'h3'
import type { Types } from 'mongoose'
import { Notification, type INotification } from '../models/Notification'
import { Player } from '../models/Player'
import { PushDevice } from '../models/PushDevice'
import { Session } from '../models/Session'
import { isPushConfigured, sendFirebaseMessage, type FirebaseMessage } from './firebase'
import { listDisplayNames } from './playerAccounts'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { replacePlayerNames } from '~/utils/displayNames'
import { PUSH_CATEGORY_OF, PUSH_CHANNELS, pushChannelOf, resolvePushPreferences } from '~/utils/missives'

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
  const live = new Set(await Session.distinct('tokenHash', {
    tokenHash: { $in: devices.map((device) => device.sessionHash) },
    userKey: playerKey,
    expiresAt: { $gt: new Date() },
  }))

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

  const names = missive.players?.length
    ? new Map((await listDisplayNames()).map((entry) => [normalizeDeckIdentityKey(entry.name), entry.displayName]))
    : new Map<string, string>()
  const shown = (text: string) => replacePlayerNames(text, missive.players, (name) => names.get(normalizeDeckIdentityKey(name)) || name)
  const id = missive._id.toString()
  const channel = pushChannelOf(missive.type)

  await pushToPlayer(missive.recipientKey, {
    notification: { title: shown(missive.title), body: shown(missive.message) },
    data: { missiveId: id, missiveType: missive.type, ...(missive.tradeId ? { tradeId: missive.tradeId } : {}) },
    android: {
      priority: channel === PUSH_CHANNELS.quiet ? 'NORMAL' : 'HIGH',
      // A phone that was off for longer does not get old news.
      ttl: '86400s',
      notification: { channel_id: channel, tag: id },
    },
  })
}
