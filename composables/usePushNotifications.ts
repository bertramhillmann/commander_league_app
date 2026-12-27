import type { PluginListenerHandle } from '@capacitor/core'
import type { AppNotification } from '~/utils/realtime'
import { MISSIVE_PAGES, PUSH_CHANNELS } from '~/utils/missives'

/**
 * Push notifications on this phone. They only exist in the Android app.
 *
 * - website: not the app, so nothing to receive here.
 * - outdated: an app built before the push plugin was added.
 * - unconfigured: the server has no Firebase key.
 * - off / on: the player's choice for this phone.
 * - denied: Android blocks them; only its app settings can undo that.
 */
export type PushAccess = 'unknown' | 'website' | 'outdated' | 'unconfigured' | 'off' | 'denied' | 'on'

async function loadPlugin() {
  const { Capacitor } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform()) return { missing: 'website' as const }
  if (!Capacitor.isPluginAvailable('PushNotifications')) return { missing: 'outdated' as const }
  const { PushNotifications } = await import('@capacitor/push-notifications')
  // In an object: a plugin returned by itself from an async function would be asked for a then().
  return { PushNotifications }
}

type Plugin = NonNullable<Awaited<ReturnType<typeof loadPlugin>>['PushNotifications']>

/** Remembers per player that this phone wants push notifications. */
const storageKey = (user: string) => `push:enabled:${user}`

/** Asks Firebase for this phone's token. Crashes an app built without google-services.json. */
async function requestToken(PushNotifications: Plugin) {
  const listeners: PluginListenerHandle[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<string>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Google did not answer. Are you online?')), 20_000)
      void (async () => {
        listeners.push(await PushNotifications.addListener('registration', ({ value }) => resolve(value)))
        listeners.push(await PushNotifications.addListener('registrationError', ({ error }) => reject(new Error(error))))
        await PushNotifications.register()
      })().catch(reject)
    })
  } finally {
    clearTimeout(timer)
    for (const listener of listeners) void listener.remove()
  }
}

async function registerPhone(PushNotifications: Plugin) {
  await PushNotifications.createChannel({ id: PUSH_CHANNELS.default, name: 'Missives', importance: 4 })
  await PushNotifications.createChannel({ id: PUSH_CHANNELS.quiet, name: 'Reminders', description: 'Silent: they arrive at night', importance: 2 })
  const token = await requestToken(PushNotifications)
  await $fetch('/api/account/push/device', { method: 'PUT', body: { token } })
}

export function usePushNotifications() {
  const { user } = useAuth()
  const access = useState<PushAccess>('push:access', () => 'unknown')
  const busy = useState('push:busy', () => false)

  /** Reads the current state without asking the player. */
  async function refresh(configured: boolean) {
    const { PushNotifications, missing } = await loadPlugin()
    if (!PushNotifications) return (access.value = missing)
    if (!configured) return (access.value = 'unconfigured')
    const { receive } = await PushNotifications.checkPermissions()
    if (receive === 'denied') return (access.value = 'denied')
    return (access.value = receive === 'granted' && user.value && localStorage.getItem(storageKey(user.value)) ? 'on' : 'off')
  }

  /** Asks for Android's permission and registers this phone. Throws when registering fails. */
  async function enable() {
    const { PushNotifications } = await loadPlugin()
    if (!PushNotifications || !user.value) return
    busy.value = true
    try {
      const { receive } = await PushNotifications.requestPermissions()
      if (receive !== 'granted') {
        access.value = 'denied'
        return
      }
      await registerPhone(PushNotifications)
      localStorage.setItem(storageKey(user.value), '1')
      access.value = 'on'
    } finally {
      busy.value = false
    }
  }

  async function disable() {
    if (!user.value) return
    busy.value = true
    try {
      await $fetch('/api/account/push/device', { method: 'DELETE' })
      localStorage.removeItem(storageKey(user.value))
      access.value = 'off'
    } finally {
      busy.value = false
    }
  }

  return { access, busy, refresh, enable, disable }
}

/** Started once by app.vue: opens tapped notifications and keeps this phone registered. */
export async function startPushNotifications() {
  const { user } = useAuth()
  const { openTrade } = useTradeDialog()
  const { dismiss } = useRealtimeNotifications()
  const router = useRouter()

  const { PushNotifications } = await loadPlugin()
  if (!PushNotifications) return

  // Android keeps the tap that opened the app until this listener is there.
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const { missiveId, missiveType, tradeId } = (notification.data ?? {}) as Record<string, string | undefined>
    if (!user.value) return
    if (tradeId) {
      openTrade(tradeId)
      return
    }
    const page = MISSIVE_PAGES[missiveType as AppNotification['type']]
    if (!page) return
    // Opening its page reads a missive, like in the list.
    if (missiveId) void dismiss(missiveId).catch(() => {})
    void router.push(page.path)
  })

  // The token can change, and every sign-in is a new session: register again each time.
  watch(user, async (name) => {
    if (!name || !localStorage.getItem(storageKey(name))) return
    try {
      const { configured } = await $fetch<{ configured: boolean }>('/api/account/push')
      const { receive } = await PushNotifications.checkPermissions()
      if (configured && receive === 'granted') await registerPhone(PushNotifications)
    } catch (error) {
      console.warn('[Push] Could not register this phone', error)
    }
  }, { immediate: true })
}
