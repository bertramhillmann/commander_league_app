import type { QuickTradeOffer } from './quickTrade'

/** A deck its owner lets the other player look at, once (server/utils/deckShares). */
export interface SharedDeckOffer {
  /** What the deck is called. */
  label: string
  /** The other player has looked at it. */
  opened?: boolean
}

/** What one player reminds the other of: trades the other still has to do something in. */
export interface TradeReminder {
  tradeId: string
  text: string
}

/**
 * Chat between two players. Messages only pass through the server (server/utils/chat):
 * they are kept in the browsers of the two players (composables/useChat), never in the database.
 */
export interface ChatMessage {
  /** Chosen by the sender's browser, so it recognises its own message when it comes back. */
  id: string
  /** Keys (normalizeDeckIdentityKey) of the two players. */
  from: string
  to: string
  /** The sender's internal name. */
  fromName: string
  text: string
  /** When the server passed it on (ISO). */
  sentAt: string
  /** A quick trade offered with this message, whose id is then the offer's. */
  trade?: QuickTradeOffer
  /** A deck shared with this message, whose id is then the share's. */
  deck?: SharedDeckOffer
  reminders?: TradeReminder[]
}

/** offline: the other player is not connected. busy: too many messages at once. */
export type ChatFailure = 'offline' | 'busy'

export const MAX_CHAT_LENGTH = 1000

/** A chat message as it is sent; empty when there is nothing to send. */
export function normalizeChatText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim().slice(0, MAX_CHAT_LENGTH) : ''
}
