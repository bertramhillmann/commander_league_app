import type { Peer } from 'crossws'
import { relayChat } from '../utils/chat'
import {
  announceOnlinePlayers, authenticateRealtimeMessage, authorizeRealtime, clearRealtimeAuthTimer,
  hasRealtimeSession, noteRealtimeActivity, registerRealtimePeer, removeRealtimePeer, sendOnlinePlayers, sendRealtime,
  startRealtimeAuthTimer,
} from '../utils/realtime'

function admit(peer: Peer) {
  registerRealtimePeer(peer.context.playerKey as string, peer)
  sendRealtime(peer, { version: 1, type: 'connection.ready' })
  sendOnlinePlayers(peer)
  announceOnlinePlayers()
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
    noteRealtimeActivity(peer)
    // Room for a chat message of the longest length (MAX_CHAT_LENGTH), whatever its characters.
    if (message.uint8Array().length > 8192) return peer.close(1009, 'Message too large')
    try {
      const payload = message.json<{ version?: number, type?: string, id?: unknown, to?: unknown, text?: unknown }>()
      if (payload?.version === 1 && payload.type === 'connection.ping') {
        sendRealtime(peer, { version: 1, type: 'connection.pong' })
        return
      }
      if (payload?.version === 1 && payload.type === 'chat.send') {
        if (!hasRealtimeSession(peer)) return peer.close(1008, 'Session expired')
        relayChat(peer, payload)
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
