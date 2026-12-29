/**
 * "@tasks", written in any chat: lists what the player still has to do (server/utils/tasks).
 * It is not sent to the other player; the list shows in that chat for its writer alone.
 */

export const TASKS_COMMAND = '@tasks'

export const isTasksText = (text: string) => text.trim().toLowerCase() === TASKS_COMMAND

export interface TaskEntry {
  /** Internal name of the player it is about. */
  player: string
  text: string
  /** Nothing to do right now: it is the other player's turn. */
  waiting?: boolean
  /** Opens this trade … */
  tradeId?: string
  /** … or this page. */
  path?: string
}

export interface TaskGroup {
  title: string
  /** Work of the league's admins, not the player's own. */
  admin?: boolean
  tasks: TaskEntry[]
}
