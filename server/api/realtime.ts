import { authorizeRealtime, registerRealtimePeer, removeRealtimePeer, sendRealtime } from '../utils/realtime'

export default defineWebSocketHandler({
  upgrade: authorizeRealtime,
  open(peer) {
    registerRealtimePeer(peer.context.playerKey as string, peer)
    sendRealtime(peer, { version: 1, type: 'connection.ready' })
  },
  message(peer, message) {
    if (message.uint8Array().length > 1024) return peer.close(1009, 'Message too large')
    try {
      const payload = message.json<{ version?: number, type?: string }>()
      if (payload?.version === 1 && payload.type === 'connection.ping') {
        sendRealtime(peer, { version: 1, type: 'connection.pong' })
        return
      }
    } catch {
      // Invalid messages are closed below.
    }
    peer.close(1008, 'Unsupported message')
  },
  close(peer) {
    removeRealtimePeer(peer.context.playerKey as string, peer)
  },
})
