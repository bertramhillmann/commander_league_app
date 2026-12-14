import type { AppNotification, RealtimeEvent } from '~/utils/realtime'

export function useRealtimeNotifications() {
  const notifications = useState<AppNotification[]>('realtime:notifications', () => [])
  const tradeRevision = useState<number>('realtime:trade-revision', () => 0)
  /** Latest cardpool change pushed by the server; seq goes up with every one. */
  const cardpoolChange = useState<{ playerKey: string, seq: number }>('realtime:cardpool-change', () => ({ playerKey: '', seq: 0 }))

  async function dismiss(id: string) {
    await $fetch('/api/notifications/' + id, { method: 'PATCH' })
    notifications.value = notifications.value.filter(item => item.id !== id)
  }

  return { notifications, tradeRevision, cardpoolChange, dismiss }
}

export function startRealtimeNotifications() {
  const { user } = useAuth()
  const { notifications, tradeRevision, cardpoolChange } = useRealtimeNotifications()
  const { setDisplayName } = usePlayerNames()

  watch(user, (username, _, onCleanup) => {
    notifications.value = []
    if (!username) return

    let stopped = false
    let socket: WebSocket | undefined
    let reconnect: ReturnType<typeof setTimeout> | undefined
    let attempts = 0
    let alive = false

    function receive(items: AppNotification[]) {
      if (stopped) return
      const known = new Set(notifications.value.map(item => item.id))
      const incoming = items.filter(item => !known.has(item.id))
      if (incoming.some(item => item.type.startsWith('trade.'))) tradeRevision.value++
      if (incoming.length) {
        notifications.value = [...incoming, ...notifications.value]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      }
    }

    async function sync() {
      const items = await $fetch<AppNotification[]>('/api/notifications').catch(() => null)
      if (items) receive(items)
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
        void sync()
      }
      connection.onmessage = ({ data }) => {
        try {
          const message = JSON.parse(data) as RealtimeEvent
          alive = true
          if (message.version === 1 && message.type === 'notification.created') receive([message.data])
          if (message.version === 1 && message.type === 'player.renamed' && !stopped) {
            setDisplayName(message.data.name, message.data.displayName)
          }
          if (message.version === 1 && message.type === 'cardpool.changed' && !stopped) {
            cardpoolChange.value = { playerKey: message.data.playerKey, seq: cardpoolChange.value.seq + 1 }
          }
        } catch {
          // A malformed frame has no effect on notification state.
        }
      }
      connection.onclose = ({ code }) => {
        if (stopped || code === 1008) return
        const wait = Math.min(30_000, 1000 * 2 ** attempts++)
        reconnect = setTimeout(connect, wait)
      }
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
      socket?.close()
      clearTimeout(reconnect)
      clearInterval(heartbeat)
      clearInterval(resync)
      window.removeEventListener('focus', sync)
    })
  }, { immediate: true })
}
