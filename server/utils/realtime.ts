import { getPlayerSessionByToken, playerSessionTokenFromHeaders } from './playerAuth'
import type { Peer } from 'crossws'
import type { RealtimeEvent } from '~/utils/realtime'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

const connections = new Map<string, Set<Peer>>()

export function authorizeRealtime(request: { headers: Headers, url: string, context: Record<string, unknown> }) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('host') ?? new URL(request.url).host
  if (!origin || !['https://' + host, 'http://' + host].includes(origin)) {
    return new Response('Origin is forbidden', { status: 403 })
  }
  const token = playerSessionTokenFromHeaders(request.headers)
  const session = getPlayerSessionByToken(token)
  if (!session) return new Response('Authentication required', { status: 401 })
  request.context.token = token
  request.context.playerKey = normalizeDeckIdentityKey(session.user)
  request.context.playerName = session.user
}

export function hasRealtimeSession(peer: Peer) {
  return typeof peer.context.token === 'string' && Boolean(getPlayerSessionByToken(peer.context.token))
}

export function registerRealtimePeer(playerKey: string, peer: Peer) {
  const peers = connections.get(playerKey) ?? new Set<Peer>()
  peers.add(peer)
  connections.set(playerKey, peers)
}

export function removeRealtimePeer(playerKey: string, peer: Peer) {
  const peers = connections.get(playerKey)
  peers?.delete(peer)
  if (peers?.size === 0) connections.delete(playerKey)
}

export function sendRealtime(peer: Peer, event: RealtimeEvent) {
  if (!hasRealtimeSession(peer)) {
    peer.close(1008, 'Session expired')
    return
  }
  peer.send(JSON.stringify(event))
}

function publishToPeers(peers: Iterable<Peer>, event: RealtimeEvent) {
  for (const peer of peers) {
    try {
      sendRealtime(peer, event)
    } catch {
      peer.close()
    }
  }
}

export function publishToPlayer(playerKey: string, event: RealtimeEvent) {
  publishToPeers([...(connections.get(playerKey) ?? [])], event)
}

/** Every signed-in player connected to this instance. */
export function publishToAll(event: RealtimeEvent) {
  publishToPeers([...connections.values()].flatMap((peers) => [...peers]), event)
}
