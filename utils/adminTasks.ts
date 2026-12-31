/**
 * Open admin work that can be decided in the admin popup (components/admin/AdminPopup.vue),
 * e.g. from the "@tasks" list in a chat.
 */

export type AdminTaskKind = 'cards' | 'return' | 'game' | 'ticket' | 'looster' | 'foils'

/**
 * player: internal name of the player it is about. A player's irregular cards are one task.
 * The foils of all players ("@foils") are one task about nobody in particular.
 */
export type AdminTask =
  | { kind: 'cards', player: string }
  | { kind: 'foils' }
  | { kind: Exclude<AdminTaskKind, 'cards' | 'foils'>, player: string, id: string }

/** A task with an id: a shop return, paper game, ticket or Looster. */
export type AdminTaskWithId = Extract<AdminTask, { id: string }>

/** A task about one player. */
export type PlayerAdminTask = Exclude<AdminTask, { kind: 'foils' }>

export const ADMIN_TASK_TITLES: Record<AdminTaskKind, string> = {
  cards: 'Irregular cards',
  return: 'Shop return',
  game: 'Paper game',
  ticket: 'Ticket',
  looster: 'Declined Looster',
  foils: 'Foils',
}

/** The page the same work can be done on, or null. */
export function adminTaskPage(task: AdminTask): { path: string, label: string } | null {
  switch (task.kind) {
    case 'cards': return { path: '/admin/log', label: 'Open the cardpool log' }
    case 'return': return { path: '/admin/returns', label: 'Open returns' }
    case 'game': return { path: '/gameList', label: 'Open the game list' }
    case 'ticket': return { path: `/tickets?ticket=${encodeURIComponent(task.id)}`, label: 'Open tickets' }
    case 'looster': return { path: '/shop', label: 'Open the shop' }
    case 'foils': return null
  }
}

/** The same for the same piece of work. */
export const adminTaskKey = (task: AdminTask) => `${task.kind}:${task.kind === 'cards' ? task.player.toLowerCase() : task.kind === 'foils' ? 'all' : task.id}`

/** An irregular card waiting for a decision, with all its irregular copies. */
export interface IrregularCard {
  name: string
  copies: number
  /** Where the copies came from, e.g. "Irregular" or "Event-Set". */
  sources: string[]
}

/** Cards a player marked foil, for "@foils" (GET /api/admin/foils). */
export interface FoilRecord {
  /** Internal name of the owner. */
  player: string
  card: string
  /** How many of their copies are foil. */
  copies: number
  /** When the newest of them was marked foil (ISO); null when marked before this was kept. */
  foilAt: string | null
  /** When an admin last asked for proof (ISO), or null. */
  requestedAt: string | null
}
