import { splitGameComment, type MentionablePlayer } from './gameComments'

/**
 * Quick games, written in the chat: "@game: @Franz, @Lars, @Pierre" opens a Play lobby and
 * invites these players (composables/useQuickGame). It is not sent as a message.
 */

export const QUICK_GAME_EXAMPLE = '@game: @Player, @Player, @Player'

const PREFIX = /^\s*@game\s*:/i

/** Starts like a quick game: its @ offers the players who are online. */
export const startsQuickGame = (text: string) => PREFIX.test(text)

/** Internal names of the players tagged, each once. `rest`: what is neither a player nor a comma. */
export function parseQuickGame(text: string, players: MentionablePlayer[]): { players: string[], rest: string } {
  const parts = splitGameComment(text.replace(PREFIX, ''), players)
  return {
    players: [...new Set(parts.flatMap((part) => part.player ?? []))],
    rest: parts.filter((part) => !part.player).map((part) => part.text).join(' ').replace(/[\s,;+&]+/g, ' ').trim(),
  }
}

/** The "@…" of a quick game the caret stands in, or null: also once it names a player in full. */
export function quickGameToken(text: string, caret: number, players: MentionablePlayer[]): { query: string, start: number, end: number } | null {
  const prefix = PREFIX.exec(text)?.[0].length ?? 0
  if (!prefix || caret < prefix) return null
  const last = splitGameComment(text.slice(prefix, caret), players).at(-1)
  const query = last && !last.player && !last.card ? /@([^@[\]\n,;]{0,40})$/.exec(last.text)?.[1] : undefined
  return query === undefined ? null : { query, start: caret - query.length - 1, end: caret }
}
