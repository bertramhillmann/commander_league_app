import { generateVAPIDKeys, sendNotification, WebPushError, type PushSubscription } from 'web-push'
import { PushBrowser } from '../models/PushBrowser'
import { PushKey } from '../models/PushKey'
import { liveSessionHashes } from './playerAuth'

// Notifications to browsers (Web Push). public/push-sw.js shows them, also while the site is closed.

export type BrowserMessage = {
  title: string
  body: string
  /** A newer notification with the same tag replaces the older one. */
  tag: string
  /** Page a click opens when the site is not open. */
  path: string
}

// The server sends requests to the address a browser hands in, so only the real push services are accepted.
const PUSH_SERVICES = [
  'fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com',
]

let keys: Promise<{ publicKey: string, privateKey: string }> | undefined

async function loadKeys() {
  const _id = 'vapid'
  const stored = await PushKey.findById(_id).lean()
  if (stored) return stored
  try {
    await PushKey.updateOne({ _id }, { $setOnInsert: generateVAPIDKeys() }, { upsert: true })
  } catch (error) {
    // Another app instance made them at the same moment.
    if ((error as { code?: number }).code !== 11000) throw error
  }
  const created = await PushKey.findById(_id).lean()
  if (!created) throw new Error('Push keys unavailable')
  return created
}

function getKeys() {
  keys ??= loadKeys().catch((error) => {
    keys = undefined
    throw error
  })
  return keys
}

/** What a browser needs to subscribe. */
export async function browserPushKey() {
  return (await getKeys()).publicKey
}

/** A browser's subscription from a request's body, or null when it is not one. */
export function parseSubscription(value: unknown): PushSubscription | null {
  const { endpoint, keys } = (value ?? {}) as { endpoint?: unknown, keys?: { p256dh?: unknown, auth?: unknown } }
  if (typeof endpoint !== 'string' || endpoint.length > 2048 || !URL.canParse(endpoint)) return null
  const { protocol, hostname, port } = new URL(endpoint)
  if (protocol !== 'https:' || port || !PUSH_SERVICES.some(host => hostname === host || hostname.endsWith('.' + host))) return null
  const { p256dh, auth } = keys ?? {}
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return null
  if (!/^[\w-]{80,100}={0,2}$/.test(p256dh) || !/^[\w-]{20,30}={0,2}$/.test(auth)) return null
  return { endpoint, keys: { p256dh, auth } }
}

/** Sends to every browser the player is still signed in on. Returns how many took it. */
export async function pushToBrowsers(playerKey: string, message: BrowserMessage, ttlSeconds: number) {
  const browsers = await PushBrowser.find({ playerKey }).lean()
  if (!browsers.length) return 0
  const live = await liveSessionHashes(playerKey, browsers.map(browser => browser.sessionHash))
  const { publicKey, privateKey } = await getKeys()

  const results = await Promise.all(browsers.map(async ({ endpoint, keys, origin, sessionHash }) => {
    try {
      if (live.has(sessionHash)) {
        await sendNotification({ endpoint, keys }, JSON.stringify(message), {
          TTL: ttlSeconds,
          urgency: 'high',
          timeout: 10_000,
          vapidDetails: { subject: origin, publicKey, privateKey },
        })
        return true
      }
    } catch (error) {
      // 404 and 410: the browser took the permission back or was removed.
      if (!(error instanceof WebPushError && [404, 410].includes(error.statusCode))) {
        console.warn('[Push] Could not send to a browser', (error as Error)?.message)
        return false
      }
    }
    // With the session, so a browser that signed in again meanwhile stays registered.
    await PushBrowser.deleteOne({ endpoint, sessionHash })
    return false
  }))
  return results.filter(Boolean).length
}
