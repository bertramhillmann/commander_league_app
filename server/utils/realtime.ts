import {
  bearerTokenFromHeaders, cookieTokenFromHeaders, isSessionHashLive, resolvePlayerSession, type PlayerSession,
} from './playerAuth'
import type { Peer, Message } from 'crossws'
import type { RealtimeEvent } from '~/utils/realtime'

const connections = new Map<string, Set<Peer>>()
// A socket opened without credentials must send { type: 'auth', token } this soon.
const AUTH_TIMEOUT_MS = 5000
const authTimers = new Map<string, ReturnType<typeof setTimeout>>()

// Clients ping every 25 s, background tabs about once a minute. A connection
// silent for longer is gone (a sleeping laptop never sends a close).
const SILENT_MS = 150_000
const SWEEP_MS = 30_000
// A page reload reconnects within this time, so it does not flicker offline.
const OFFLINE_GRACE_MS = 4000
let announcedOnline = ''
let sweepTimer: ReturnType<typeof setInterval> | undefined

type UpgradeRequest = { headers: Headers, url: string, context: Record<string, unknown> }

function adoptSession(context: Record<string, unknown>, session: PlayerSession) {
  context.tokenHash = session.tokenHash
  context.playerKey = session.userKey
  context.playerName = session.user
  context.awaitingAuth = false
}

/**
 * Authenticates a socket upgrade. The website sends its cookie (same origin
 * only). An app sends `Authorization: Bearer`, a `token` query parameter, or
 * opens without credentials and sends { type: 'auth', token } first.
 */
export async function authorizeRealtime(request: UpgradeRequest) {
  const explicit = bearerTokenFromHeaders(request.headers) ?? new URL(request.url).searchParams.get('token') ?? undefined
  if (explicit) {
    const session = await resolvePlayerSession(explicit).catch(() => null)
    if (!session) return new Response('Authentication required', { status: 401 })
    adoptSession(request.context, session)
    return
  }

  const cookie = cookieTokenFromHeaders(request.headers)
  const origin = request.headers.get('origin')
  const host = request.headers.get('host') ?? new URL(request.url).host
  const sameOrigin = Boolean(origin && ['https://' + host, 'http://' + host].includes(origin))
  if (cookie && sameOrigin) {
    const session = await resolvePlayerSession(cookie).catch(() => null)
    if (!session) return new Response('Authentication required', { status: 401 })
    adoptSession(request.context, session)
    return
  }

  // No usable credentials yet: the first message has to bring a token.
  request.context.awaitingAuth = true
}

/** Closes a socket that has not authenticated in time. Call from open(). */
export function startRealtimeAuthTimer(peer: Peer) {
  if (!peer.context.awaitingAuth) return
  authTimers.set(peer.id, setTimeout(() => {
    authTimers.delete(peer.id)
    if (peer.context.awaitingAuth) peer.close(1008, 'Authentication required')
  }, AUTH_TIMEOUT_MS))
}

export function clearRealtimeAuthTimer(peer: Peer) {
  const timer = authTimers.get(peer.id)
  if (timer) clearTimeout(timer)
  authTimers.delete(peer.id)
}

/**
 * Handles the { type: 'auth', token } message of a socket still waiting for it.
 * Returns true once the socket is authenticated; anything else closes it.
 */
export async function authenticateRealtimeMessage(peer: Peer, message: Message) {
  if (peer.context.authenticating) {
    peer.close(1008, 'Authentication required')
    return false
  }
  let token: unknown
  try {
    if (message.uint8Array().length <= 1024) {
      const payload = message.json<{ type?: unknown, token?: unknown }>()
      if (payload?.type === 'auth') token = payload.token
    }
  } catch {
    // Closed below.
  }
  if (typeof token !== 'string') {
    peer.close(1008, 'Authentication required')
    return false
  }
  peer.context.authenticating = true
  const session = await resolvePlayerSession(token).catch(() => null)
  peer.context.authenticating = false
  clearRealtimeAuthTimer(peer)
  if (!session) {
    peer.close(1008, 'Authentication required')
    return false
  }
  adoptSession(peer.context, session)
  return true
}

export function hasRealtimeSession(peer: Peer) {
  return isSessionHashLive(peer.context.tokenHash)
}

export function registerRealtimePeer(playerKey: string, peer: Peer) {
  const peers = connections.get(playerKey) ?? new Set<Peer>()
  peers.add(peer)
  connections.set(playerKey, peers)
  noteRealtimeActivity(peer)
  sweepTimer ??= setInterval(sweepConnections, SWEEP_MS)
}

export function removeRealtimePeer(playerKey: string, peer: Peer) {
  const peers = connections.get(playerKey)
  peers?.delete(peer)
  if (peers?.size === 0) {
    connections.delete(playerKey)
    setTimeout(announceOnlinePlayers, OFFLINE_GRACE_MS)
  }
}

export function noteRealtimeActivity(peer: Peer) {
  peer.context.seenAt = Date.now()
}

/** The app is open somewhere, if only in the background. */
export function isPlayerConnected(playerKey: string) {
  return [...(connections.get(playerKey) ?? [])].some(hasRealtimeSession)
}

function onlinePlayersEvent(): RealtimeEvent {
  const playerKeys = [...connections.keys()].filter(isPlayerConnected).sort()
  return { version: 1, type: 'players.online', data: { playerKeys } }
}

/** Everyone with a live connection, by nameKey. */
export function connectedPlayerKeys() {
  return [...connections.keys()].filter(isPlayerConnected)
}

export function sendOnlinePlayers(peer: Peer) {
  sendRealtime(peer, onlinePlayersEvent())
}

/** Tells everyone who is online, if that changed since the last time. */
export function announceOnlinePlayers() {
  const event = onlinePlayersEvent()
  const online = JSON.stringify(event)
  if (online === announcedOnline) return
  announcedOnline = online
  publishToAll(event)
}

/** Drops connections that went silent or whose session ended. */
function sweepConnections() {
  for (const [playerKey, peers] of [...connections]) {
    for (const peer of [...peers]) {
      const silent = Date.now() - Number(peer.context.seenAt) > SILENT_MS
      if (!silent && hasRealtimeSession(peer)) continue
      removeRealtimePeer(playerKey, peer)
      // A connection that is silent but alive comes back on its own; an ended session does not.
      if (silent) peer.close(1001, 'Connection silent')
      else peer.close(1008, 'Session expired')
    }
  }
  if (!connections.size) {
    clearInterval(sweepTimer)
    sweepTimer = undefined
  }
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
