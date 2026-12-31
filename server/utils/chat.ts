import type { Peer } from 'crossws'
import { isPlayerConnected, publishToPlayer, sendRealtime } from './realtime'
import { noteChatText } from './mellon'
import { noteChatMessage } from './beetlejuice'
import { noteKenobi } from './kenobi'
import { normalizeChatText, type ChatFailure, type ChatMessage } from '~/utils/chat'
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

/** Why a message cannot go out now, or null. Counts towards the sender's budget. */
export function chatObstacle(from: string, to: string): ChatFailure | null {
  return !isPlayerConnected(to) ? 'offline' : !withinBudget(from) ? 'busy' : null
}

/** Sends a message to both players, as of now. */
export function publishChat(message: Omit<ChatMessage, 'sentAt'>): ChatMessage {
  const data = { ...message, sentAt: new Date().toISOString() }
  const event = { version: 1 as const, type: 'chat.message' as const, data }
  publishToPlayer(message.to, event)
  publishToPlayer(message.from, event)
  return data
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
  // Said the word (SPEAK FRIEND AND ENTER, server/utils/mellon), whether it gets through or not.
  noteChatText({ name: peer.context.playerName as string, nameKey: from }, text)
  // Said three times in a row (BEETLEJUICE, server/utils/beetlejuice).
  noteChatMessage({ name: peer.context.playerName as string, nameKey: from }, to, text)
  // The answer to "hello there" (HELLO THERE, GENERAL KENOBI, server/utils/kenobi).
  noteKenobi({ name: peer.context.playerName as string, nameKey: from }, to, text)

  const reason = chatObstacle(from, to)
  if (reason) return sendRealtime(peer, { version: 1, type: 'chat.failed', data: { id, to, reason } })

  publishChat({ id, from, to, fromName: peer.context.playerName as string, text })
}
