import type { Peer } from 'crossws'
import { isPlayerConnected, publishToPlayer, sendRealtime } from './realtime'
import { normalizeChatText } from '~/utils/chat'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

// Per player: more than anyone types, but it stops a flood.
const BUDGET = 12
const BUDGET_WINDOW_MS = 10_000
const recentlySent = new Map<string, number[]>()

function withinBudget(playerKey: string) {
  const now = Date.now()
  const recent = (recentlySent.get(playerKey) ?? []).filter((at) => now - at < BUDGET_WINDOW_MS)
  const allowed = recent.length < BUDGET
  if (allowed) recent.push(now)
  recentlySent.set(playerKey, recent)
  return allowed
}

/**
 * Passes a chat message on to the other player, and back to every connection of the sender,
 * whose browsers take that as the receipt. Nothing is stored, so a player who is not
 * connected cannot get it: the sender is told so.
 */
export function relayChat(peer: Peer, payload: { id?: unknown, to?: unknown, text?: unknown }) {
  const from = peer.context.playerKey as string
  const id = typeof payload.id === 'string' && /^[\w-]{8,64}$/.test(payload.id) ? payload.id : ''
  const to = typeof payload.to === 'string' ? normalizeDeckIdentityKey(payload.to) : ''
  const text = normalizeChatText(payload.text)
  if (!id || !text || !to || to === from) return

  const reason = !isPlayerConnected(to) ? 'offline' : !withinBudget(from) ? 'busy' : null
  if (reason) return sendRealtime(peer, { version: 1, type: 'chat.failed', data: { id, to, reason } })

  const event = {
    version: 1 as const,
    type: 'chat.message' as const,
    data: { id, from, to, fromName: peer.context.playerName as string, text, sentAt: new Date().toISOString() },
  }
  publishToPlayer(to, event)
  publishToPlayer(from, event)
}
