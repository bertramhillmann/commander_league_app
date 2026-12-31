import { grantUnlock, unlockPlayerOf } from './unlocks'
import type { NoteGroup } from '~/utils/chatNotes'

/**
 * ARBEIT, ARBEIT ('peon', utils/unlocks): a player who is not an admin writes "@tasks" in a chat
 * (composables/useChatCommands asks GET /api/tasks?command=tasks) while more than PEON_TASKS
 * entries of their own are listed (admin groups never count).
 */

export const PEON_TASKS = 10

let settled = false

export const ownTaskCount = (groups: readonly NoteGroup[]) =>
  groups.filter(group => !group.admin).reduce((sum, group) => sum + group.entries.length, 0)

/** After "@tasks" was answered. Never throws. */
export function notePeon(session: { user: string, userKey: string }, groups: readonly NoteGroup[]) {
  if (settled || ownTaskCount(groups) <= PEON_TASKS) return
  settled = true
  void unlockPlayerOf(session).then(player => grantUnlock('peon', player)).catch((error) => {
    settled = false
    console.error('[unlocks] ARBEIT, ARBEIT could not be granted', error)
  })
}
