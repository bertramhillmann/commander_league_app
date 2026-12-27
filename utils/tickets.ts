/**
 * Tickets: feature requests, bugs, rule questions … that players file, and admins
 * mark as done with a note on what was changed (see pages/tickets.vue).
 */
export type TicketCategory = 'feature' | 'bug' | 'rule' | 'balance' | 'other'
export type TicketStatus = 'open' | 'done'

export const TICKET_CATEGORIES: TicketCategory[] = ['feature', 'bug', 'rule', 'balance', 'other']

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  feature: 'Feature request',
  bug: 'Bug',
  rule: 'Rule clarification',
  balance: 'Balance',
  other: 'Other',
}

/** One-line hint in the new-ticket form. */
export const TICKET_CATEGORY_HINTS: Record<TicketCategory, string> = {
  feature: 'Something the app should do, or do differently.',
  bug: 'Something that is broken: what you did, what happened, what you expected.',
  rule: 'A rule that is unclear, or a situation the rules do not cover.',
  balance: 'Points, ratings, shop prices or anything that feels off.',
  other: 'Anything else.',
}

export const TICKET_TITLE_MAX_LENGTH = 120
export const TICKET_DESCRIPTION_MAX_LENGTH = 4000
export const TICKET_RESOLUTION_MAX_LENGTH = 4000

export function isTicketCategory(value: unknown): value is TicketCategory {
  return typeof value === 'string' && (TICKET_CATEGORIES as string[]).includes(value)
}

/** A ticket as the API sends it. */
export interface TicketRecord {
  id: string
  category: TicketCategory
  title: string
  description: string
  /** Internal name of the player who filed it. */
  author: string
  status: TicketStatus
  /** The admin's note: what was done, how and where. */
  resolution?: string
  resolvedBy?: string
  resolvedAt?: string
  /** Seeded test data (scripts/seedDemoTickets.mjs). */
  demo?: boolean
  createdAt: string
  updatedAt: string
}
