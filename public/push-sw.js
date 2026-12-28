// Shows game invitations sent by the server (server/utils/webPush.ts), also while the site is closed.
// It handles notifications only: no page or file goes through it.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let message = {}
  try {
    message = event.data?.json() ?? {}
  } catch {
    // Browsers insist on a notification for every push, so an unreadable one shows the default text.
  }
  event.waitUntil(self.registration.showNotification(message.title || 'Commander League', {
    body: message.body || 'Open the site to see what is new.',
    icon: '/favicon.png',
    tag: message.tag || 'league',
    renotify: true,
    data: { path: message.path || '/' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    // The invitation shows on every page but a game table, so an open page only has to come forward.
    const open = windows.find(({ url }) => {
      const { origin, pathname } = new URL(url)
      return origin === self.location.origin && !pathname.startsWith('/play/table/') && pathname !== '/login'
    })
    if (open) {
      const focused = await open.focus().catch(() => null)
      if (focused) return
    }
    const target = new URL(event.notification.data?.path || '/', self.location.origin)
    await self.clients.openWindow(target.href)
  })())
})
