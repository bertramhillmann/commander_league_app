/**
 * What a chat command answers (utils/chatCommands): a note in the chat that only its writer
 * sees. It is kept with the chat's messages in this browser and never sent to anyone.
 */

import type { AdminTask } from './adminTasks'

/** Something an admin can decide right in the note (composables/useChatDecisions). */
export type NoteDecision =
  | { kind: 'game', id: string }
  | { kind: 'cards', player: string, cards: string[] }
  | { kind: 'looster', player: string, id: string }

export interface NoteEntry {
  text: string
  /** Internal name of the player it is about, shown in front of the text. */
  player?: string
  /** Internal names the text mentions, to show their display names. */
  players?: string[]
  /** Nothing to do right now: it is the other player's turn. */
  waiting?: boolean
  /** Opens this trade … */
  tradeId?: string
  /** … or this cross trade … */
  crossTradeId?: string
  /** … or this admin task, in the admin popup … */
  adminTask?: AdminTask
  /** … or this page … */
  path?: string
  /** … or writes this command into the text field. */
  insert?: string
  /** A card. With a side it can go into a quick trade: the player's own (gives) or the other player's (gets). */
  card?: { name: string, side?: 'gives' | 'gets' }
  decide?: NoteDecision
  /** What was decided. */
  done?: string
}

export interface NoteGroup {
  title: string
  /** Work of the league's admins, not the player's own. */
  admin?: boolean
  /** Shown whole, however long. */
  full?: boolean
  entries: NoteEntry[]
}

export interface ChatNote {
  /** The command it answers: a new answer takes the place of the old one. */
  command: string
  title: string
  groups: NoteGroup[]
  /** Shown when there are no groups. */
  empty?: string
}
