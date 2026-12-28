import type { PlayEvent } from '~/utils/play'

export function usePlaySocket(options: {
  table?: string
  receive: (event: PlayEvent) => void
  heartbeat?: () => void
  disconnected?: () => void
}) {
  const connected = ref(false)
  let socket: WebSocket | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let heartbeat: ReturnType<typeof setInterval> | undefined
  let attempts = 0
  let lastResponse = 0
  let stopped = false

  function send(payload: object) {
    if (socket?.readyState !== WebSocket.OPEN) return false
    socket.send(JSON.stringify(payload))
    return true
  }

  function connect() {
    const url = new URL('/api/play-socket', window.location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    if (options.table) url.searchParams.set('table', options.table)
    const connection = new WebSocket(url)
    socket = connection
    connection.onopen = () => {
      connected.value = true
      attempts = 0
      lastResponse = Date.now()
      options.heartbeat?.()
    }
    connection.onmessage = ({ data }) => {
      lastResponse = Date.now()
      try {
        const event = JSON.parse(data) as PlayEvent
        if (event.type !== 'pong') options.receive(event)
        if (event.type === 'finished' || event.type === 'deleted') {
          stopped = true
          connection.close()
        }
      } catch {
        // A malformed frame has no effect on the table.
      }
    }
    connection.onclose = ({ code }) => {
      connected.value = false
      if (stopped) return
      options.disconnected?.()
      if (code === 1008) return
      timer = setTimeout(connect, Math.min(20_000, 1000 * 2 ** attempts++))
    }
  }

  onMounted(() => {
    connect()
    heartbeat = setInterval(() => {
      if (!connected.value) return
      if (Date.now() - lastResponse > 30_000) {
        socket?.close()
        return
      }
      if (options.heartbeat) options.heartbeat()
      else send({ type: 'ping' })
    }, 10_000)
  })

  onBeforeUnmount(() => {
    stopped = true
    clearTimeout(timer)
    clearInterval(heartbeat)
    socket?.close()
  })

  return { connected, send }
}
