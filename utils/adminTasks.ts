/**
 * Open admin work that can be decided in the admin popup (components/admin/AdminPopup.vue),
 * e.g. from the "@tasks" list in a chat.
 */

export type AdminTaskKind = 'cards' | 'return' | 'game' | 'ticket' | 'looster'

/** player: internal name of the player it is about. A player's irregular cards are one task. */
export type AdminTask =
  | { kind: 'cards', player: string }
  | { kind: Exclude<AdminTaskKind, 'cards'>, player: string, id: string }

/** A task with an id: a shop return, paper game, ticket or Looster. */
export type AdminTaskWithId = Exclude<AdminTask, { kind: 'cards' }>

export const ADMIN_TASK_TITLES: Record<AdminTaskKind, string> = {
  cards: 'Irregular cards',
  return: 'Shop return',
  game: 'Paper game',
  ticket: 'Ticket',
  looster: 'Declined Looster',
}

/** The page the same work can be done on. */
export function adminTaskPage(task: AdminTask): { path: string, label: string } {
  switch (task.kind) {
    case 'cards': return { path: '/admin/log', label: 'Open the cardpool log' }
    case 'return': return { path: '/admin/returns', label: 'Open returns' }
    case 'game': return { path: '/gameList', label: 'Open the game list' }
    case 'ticket': return { path: `/tickets?ticket=${encodeURIComponent(task.id)}`, label: 'Open tickets' }
    case 'looster': return { path: '/shop', label: 'Open the shop' }
  }
}

/** The same for the same piece of work. */
export const adminTaskKey = (task: AdminTask) => `${task.kind}:${task.kind === 'cards' ? task.player.toLowerCase() : task.id}`

/** An irregular card waiting for a decision, with all its irregular copies. */
export interface IrregularCard {
  name: string
  copies: number
  /** Where the copies came from, e.g. "Irregular" or "Event-Set". */
  sources: string[]
}
