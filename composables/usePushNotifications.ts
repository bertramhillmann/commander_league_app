import type { PluginListenerHandle } from '@capacitor/core'
import type { AppNotification } from '~/utils/realtime'
import { MISSIVE_PAGES, PUSH_CHANNELS } from '~/utils/missives'

/**
 * Push notifications on this device. The Android app receives every category the player
 * allows, a browser only game invitations (see server/utils/webPush).
 *
 * - website: a browser that cannot receive any.
 * - outdated: an app built before the push plugin was added.
 * - unconfigured: the server has no Firebase key.
 * - off / on: the player's choice for this phone or browser.
 * - denied: Android or the browser blocks them; only its settings can undo that.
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

// ── Browsers ─────────────────────────────────────────────────────────────────

const browserSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** Remembers per player that this browser should stay quiet although it may show notifications. */
const browserOffKey = (user: string) => `push:browser-off:${user}`

/** Subscribes this browser and hands its address to the server. */
async function registerBrowser() {
  const { browserKey } = await $fetch<{ browserKey: string }>('/api/account/push')
  await navigator.serviceWorker.register('/push-sw.js')
  const { pushManager } = await navigator.serviceWorker.ready
  const key = Uint8Array.from(atob(browserKey.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))
  let subscription = await pushManager.getSubscription()
  // Made with another server's key: that one cannot send here.
  const used = subscription?.options.applicationServerKey
  if (subscription && used && String(new Uint8Array(used)) !== String(key)) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  await $fetch('/api/account/push/browser', { method: 'PUT', body: { subscription: subscription.toJSON() } })
}

async function browserSubscription() {
  const registration = await navigator.serviceWorker.getRegistration('/')
  return await registration?.pushManager.getSubscription() ?? null
}

async function browserAccess(user: string | null): Promise<PushAccess> {
  if (!browserSupported()) return 'website'
  if (Notification.permission === 'denied') return 'denied'
  const on = Notification.permission === 'granted' && user && !localStorage.getItem(browserOffKey(user)) && await browserSubscription()
  return on ? 'on' : 'off'
}

export function usePushNotifications() {
  const { user } = useAuth()
  const access = useState<PushAccess>('push:access', () => 'unknown')
  const busy = useState('push:busy', () => false)
  /** This device is a browser, not the app. */
  const inBrowser = useState('push:in-browser', () => false)

  /** Reads the current state without asking the player. */
  async function refresh(configured: boolean) {
    const { PushNotifications, missing } = await loadPlugin()
    inBrowser.value = missing === 'website'
    if (inBrowser.value) return (access.value = await browserAccess(user.value))
    if (!PushNotifications) return (access.value = missing)
    if (!configured) return (access.value = 'unconfigured')
    const { receive } = await PushNotifications.checkPermissions()
    if (receive === 'denied') return (access.value = 'denied')
    return (access.value = receive === 'granted' && user.value && localStorage.getItem(storageKey(user.value)) ? 'on' : 'off')
  }

  async function enableBrowser(name: string) {
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      access.value = permission === 'denied' ? 'denied' : 'off'
      return
    }
    await registerBrowser()
    localStorage.removeItem(browserOffKey(name))
    access.value = 'on'
  }

  /** Asks for permission and registers this phone or browser. Throws when registering fails. */
  async function enable() {
    const { PushNotifications } = await loadPlugin()
    if (!user.value || (!PushNotifications && !inBrowser.value)) return
    busy.value = true
    try {
      if (!PushNotifications) return await enableBrowser(user.value)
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
      if (inBrowser.value) {
        await $fetch('/api/account/push/browser', { method: 'DELETE' })
        localStorage.setItem(browserOffKey(user.value), '1')
        access.value = 'off'
        await (await browserSubscription())?.unsubscribe()
        return
      }
      await $fetch('/api/account/push/device', { method: 'DELETE' })
      localStorage.removeItem(storageKey(user.value))
      access.value = 'off'
    } finally {
      busy.value = false
    }
  }

  return { access, busy, inBrowser, refresh, enable, disable }
}

/** Started once by app.vue: opens tapped notifications and keeps this phone or browser registered. */
export async function startPushNotifications() {
  const { user } = useAuth()
  const { openTrade } = useTradeDialog()
  const crossTrade = useCrossTrade()
  const { dismiss } = useRealtimeNotifications()
  const router = useRouter()
  const { access } = usePushNotifications()

  const { PushNotifications, missing } = await loadPlugin()
  if (missing === 'website' && browserSupported()) {
    // Allowing notifications for the site is enough; every sign-in is a new session, so register each time.
    watch(user, async (name) => {
      if (!name || Notification.permission !== 'granted' || localStorage.getItem(browserOffKey(name))) return
      try {
        await registerBrowser()
        access.value = 'on'
      } catch (error) {
        console.warn('[Push] Could not register this browser', error)
      }
    }, { immediate: true })
  }
  if (!PushNotifications) return

  // Android keeps the tap that opened the app until this listener is there.
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const { missiveId, missiveType, tradeId, page: invitationPage } = (notification.data ?? {}) as Record<string, string | undefined>
    if (!user.value) return
    // Cross trade missives carry the cross trade's id as their tradeId.
    if (tradeId && missiveType?.startsWith('cross-trade.')) {
      void crossTrade.open(tradeId).catch(() => {})
      return
    }
    if (tradeId) {
      openTrade(tradeId)
      return
    }
    // A pod invitation: it is not a missive, the lobby shows it on the page.
    if (invitationPage) {
      void router.push(invitationPage)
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
