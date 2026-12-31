import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { LEAGUE_TOPICS, type AppNotification, type LeagueTopic, type RealtimeEvent } from '~/utils/realtime'
import { isUnlockId } from '~/utils/unlocks'

let sendToServer: (payload: object) => boolean = () => false

/** Sends over the open realtime connection; false while there is none. */
export function sendRealtime(payload: object) {
  return sendToServer(payload)
}

export function useRealtimeNotifications() {
  const notifications = useState<AppNotification[]>('realtime:notifications', () => [])
  const tradeRevision = useState<number>('realtime:trade-revision', () => 0)
  /** Goes up with every missive about a Looster's witness (asked, confirmed, declined). */
  const loosterRevision = useState<number>('realtime:looster-revision', () => 0)
  /** Latest cardpool change pushed by the server; seq goes up with every one. */
  const cardpoolChange = useState<{ playerKey: string, seq: number }>('realtime:cardpool-change', () => ({ playerKey: '', seq: 0 }))
  /** Keys (normalizeDeckIdentityKey) of the players connected right now. */
  const onlinePlayers = useState<string[]>('realtime:online-players', () => [])
  // Bumped per topic when games, pending games, league settings or game nights change (league.changed).
  const leagueRevision = useState<Record<LeagueTopic, number>>('realtime:league-revision', () => Object.fromEntries(LEAGUE_TOPICS.map((topic) => [topic, 0])) as Record<LeagueTopic, number>)

  async function dismiss(id: string) {
    await $fetch('/api/notifications/' + id, { method: 'PATCH' })
    notifications.value = notifications.value.filter(item => item.id !== id)
  }

  return { notifications, tradeRevision, loosterRevision, cardpoolChange, onlinePlayers, leagueRevision, dismiss }
}

/**
 * Admin log entries also show as a system notification while the site is in the
 * background, once the admin allowed it (see the admin log page). Only for
 * events pushed live, not for ones fetched on a later sync.
 */
function showSystemNotification(item: AppNotification, text: (value: string) => string) {
  const page = item.type === 'admin.log' ? '/admin/log'
    : item.type === 'shop.return-requested' ? '/admin/returns'
      : item.type === 'game.submitted' ? '/gameList' : ''
  if (!page || typeof Notification === 'undefined') return
  if (Notification.permission !== 'granted' || document.visibilityState === 'visible') return
  try {
    const alert = new Notification(text(item.title), { body: text(item.message), tag: item.id })
    alert.onclick = () => {
      window.focus()
      void navigateTo(page)
      alert.close()
    }
  } catch {
    // Some browsers (Android Chrome) only show notifications from a service worker.
  }
}

export function startRealtimeNotifications() {
  const { user } = useAuth()
  const { notifications, tradeRevision, loosterRevision, cardpoolChange, onlinePlayers, leagueRevision } = useRealtimeNotifications()
  const { revision: crossTradeRevision } = useCrossTrade()
  const { displayName, setDisplayName, withDisplayNames } = usePlayerNames()
  const { setIcon } = usePlayerIcons()

  // Pings need sound already allowed in this tab: any click or key press here allows it.
  for (const type of ['pointerdown', 'keydown'] as const) {
    window.addEventListener(type, () => unlockSounds(), { capture: true, passive: true })
  }

  watch(user, (username, _, onCleanup) => {
    notifications.value = []
    onlinePlayers.value = []
    clearUnlocks()
    if (!username) return

    let stopped = false
    let socket: WebSocket | undefined
    let reconnect: ReturnType<typeof setTimeout> | undefined
    let attempts = 0
    let alive = false
    let connectedBefore = false
    // The first sync brings what was unread already; anything after it is news.
    let synced = false

    function bumpLeague(topics: readonly LeagueTopic[]) {
      const next = { ...leagueRevision.value }
      for (const topic of topics) next[topic]++
      leagueRevision.value = next
    }

    function receive(items: AppNotification[], isNews: boolean) {
      if (stopped) return
      const known = new Set(notifications.value.map(item => item.id))
      const incoming = items.filter(item => !known.has(item.id))
      if (incoming.some(item => item.type.startsWith('trade.'))) tradeRevision.value++
      if (incoming.some(item => item.type.startsWith('looster.'))) loosterRevision.value++
      if (incoming.some(item => item.type.startsWith('cross-trade.'))) crossTradeRevision.value++
      if (isNews) {
        // Admin log entries are for admins at work; they stay quiet.
        for (const item of incoming.filter(item => item.type !== 'admin.log').reverse()) {
          alertTab(item.id, withDisplayNames(item.title, item.players))
        }
      }
      if (incoming.length) {
        notifications.value = [...incoming, ...notifications.value]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      }
    }

    async function sync() {
      const items = await $fetch<AppNotification[]>('/api/notifications').catch(() => null)
      if (!items) return
      // Yesterday's date and prize-pool reminders give way to today's, an old place in the standings to the new one.
      const unread = new Set(items.map(item => item.id))
      const isReminder = (item: AppNotification) => item.type === 'date.reminder' || item.type === 'prize-pool.reminder' || item.type === 'placement.changed'
      if (notifications.value.some(item => isReminder(item) && !unread.has(item.id))) {
        notifications.value = notifications.value.filter(item => !isReminder(item) || unread.has(item.id))
      }
      receive(items, synced)
      synced = true
    }

    function connect() {
      if (stopped) return
      const url = new URL('/api/realtime', window.location.href)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      const connection = new WebSocket(url)
      socket = connection
      connection.onopen = () => {
        attempts = 0
        alive = true
        // Back after a lost connection: whatever changed meanwhile was not announced.
        if (connectedBefore) bumpLeague(LEAGUE_TOPICS)
        connectedBefore = true
        void sync()
        // Tom may have come or gone while the connection was lost (utils/unlocks).
        void refreshUnlocks()
      }
      connection.onmessage = ({ data }) => {
        try {
          const message = JSON.parse(data) as RealtimeEvent
          alive = true
          if (message.version === 1 && message.type === 'notification.created') {
            const known = notifications.value.some(item => item.id === message.data.id)
            receive([message.data], true)
            if (!known && !stopped) {
              showSystemNotification(message.data, value => withDisplayNames(value, message.data.players))
              // Admin log entries are for admins at work; they stay quiet.
              if (message.data.type !== 'admin.log') playPingSound()
            }
          }
          if (message.version === 1 && message.type === 'player.renamed' && !stopped) {
            setDisplayName(message.data.name, message.data.displayName)
          }
          if (message.version === 1 && message.type === 'player.icon' && !stopped) {
            setIcon(message.data.name, message.data.icon)
          }
          if (message.version === 1 && message.type === 'unlocks.changed' && !stopped) void refreshUnlocks()
          if (message.version === 1 && message.type === 'king.changed' && !stopped) noteForgottenKing(message.data.name)
          if (message.version === 1 && message.type === 'unlock.found' && !stopped && isUnlockId(message.data.unlock)) {
            noteUnlockFound(message.data.unlock, message.data.name)
          }
          if (message.version === 1 && message.type === 'league.changed' && !stopped) {
            bumpLeague([message.data.topic])
          }
          if (message.version === 1 && message.type === 'cardpool.changed' && !stopped) {
            cardpoolChange.value = { playerKey: message.data.playerKey, seq: cardpoolChange.value.seq + 1 }
          }
          if (message.version === 1 && message.type === 'chat.message' && !stopped) {
            receiveChatMessage(message.data)
            // Not your own message, sent from another tab or device.
            if (message.data.from !== normalizeDeckIdentityKey(username)) {
              alertTab(message.data.id, `Message from ${displayName(message.data.fromName)}`)
            }
          }
          if (message.version === 1 && message.type === 'chat.failed' && !stopped) receiveChatFailure(message.data)
          if (message.version === 1 && message.type === 'chat.trade' && !stopped) receiveQuickTradeAnswer(message.data)
          if (message.version === 1 && message.type === 'chat.deck-opened' && !stopped) receiveDeckOpened(message.data)
          if (message.version === 1 && message.type === 'players.online' && !stopped) {
            onlinePlayers.value = message.data.playerKeys
          }
        } catch {
          // A malformed frame has no effect on notification state.
        }
      }
      connection.onclose = ({ code }) => {
        // Without a connection nobody is known to be online; the next one brings the list.
        if (!stopped) onlinePlayers.value = []
        if (stopped || code === 1008) return
        const wait = Math.min(30_000, 1000 * 2 ** attempts++)
        reconnect = setTimeout(connect, wait)
      }
    }

    sendToServer = (payload) => {
      if (socket?.readyState !== WebSocket.OPEN) return false
      socket.send(JSON.stringify(payload))
      return true
    }
    connect()
    void sync()
    const heartbeat = setInterval(() => {
      if (socket?.readyState !== WebSocket.OPEN) return
      if (!alive) {
        socket.close()
        return
      }
      alive = false
      socket.send(JSON.stringify({ version: 1, type: 'connection.ping' }))
    }, 25_000)
    const resync = setInterval(() => void sync(), 60_000)
    window.addEventListener('focus', sync)

    onCleanup(() => {
      stopped = true
      sendToServer = () => false
      socket?.close()
      clearTimeout(reconnect)
      clearInterval(heartbeat)
      clearInterval(resync)
      window.removeEventListener('focus', sync)
    })
  }, { immediate: true })
}
