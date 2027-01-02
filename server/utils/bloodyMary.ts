import type { PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'
import type { TableChatMessage } from '~/utils/play'

/**
 * BLOODY MARY! (unlock 'mary', utils/unlocks): a seated, not conceded player in a mirror match
 * (another seated player plays the same commander, partners as a pair) writes "bloody mary" three
 * times into the table's public chat: any case, "!" or not, all three in one message or spread
 * over their messages in a row. Any other message in that chat (anyone's, a notice too) starts the
 * count over. Called from the play socket's postTableChat for every message; handed out when the
 * game is recorded, like every table note. Count in memory per table.
 */

export const BLOODY_MARY_TIMES = 3
const SAID = /\bbloody\s*mary\b/gi

export const bloodyMaryCount = (text: string) => text.match(SAID)?.length ?? 0

const streaks = new Map<string, { by: string, count: number }>()

type Seat = PlayTable['players'][number]

/** The commander a seat plays, the same for both orders of a pair. */
function commanderOf(seat: Seat) {
  const names = seat.commanders.length
    ? seat.commanders.map(commander => commander.name)
    : seat.commanderName.replace(/\s*\(\d+\)$/, '').split(' / ')
  return names.map(name => name.trim().toLowerCase()).filter(Boolean).sort().join('|')
}

function inMirror(table: PlayTable, seat: Seat) {
  const commander = commanderOf(seat)
  return Boolean(commander) && table.players.some(other => other.key !== seat.key && commanderOf(other) === commander)
}

export function noteBloodyMary(table: PlayTable | undefined, message: TableChatMessage) {
  if (!table) return
  const said = message.system || message.spectator ? 0 : bloodyMaryCount(message.text)
  if (!said) {
    streaks.delete(table.id)
    return
  }
  const previous = streaks.get(table.id)
  const count = (previous?.by === message.by ? previous.count : 0) + said
  streaks.set(table.id, { by: message.by, count })
  if (count < BLOODY_MARY_TIMES) return
  streaks.delete(table.id)
  const seat = table.players.find(player => player.key === message.by)
  if (!seat || seat.conceded || !inMirror(table, seat)) return
  noteTableUnlock(table, 'mary', seat)
}

/** The table's chat is gone (table closed): so is its count. */
export function forgetBloodyMary(tableId: string) {
  streaks.delete(tableId)
}
