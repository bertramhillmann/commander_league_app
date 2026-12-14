import type { Peer } from 'crossws'
import {
  authenticateRealtimeMessage, authorizeRealtime, clearRealtimeAuthTimer, registerRealtimePeer,
  removeRealtimePeer, sendRealtime, startRealtimeAuthTimer,
} from '../utils/realtime'

function admit(peer: Peer) {
  registerRealtimePeer(peer.context.playerKey as string, peer)
  sendRealtime(peer, { version: 1, type: 'connection.ready' })
}

export default defineWebSocketHandler({
  upgrade: authorizeRealtime,
  open(peer) {
    if (peer.context.awaitingAuth) return startRealtimeAuthTimer(peer)
    admit(peer)
  },
  async message(peer, message) {
    if (peer.context.awaitingAuth) {
      if (await authenticateRealtimeMessage(peer, message)) admit(peer)
      return
    }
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
    clearRealtimeAuthTimer(peer)
    if (typeof peer.context.playerKey === 'string') removeRealtimePeer(peer.context.playerKey, peer)
  },
})
