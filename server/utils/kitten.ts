import { tallyState } from './playTally'
import type { PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'

/**
 * DISPLACER KITTEN (unlock 'kitten', utils/unlocks): the first player to bring one card back from
 * exile onto the battlefield for the third time in one table game, each time straight after it went
 * from the battlefield into exile (a blink; any player may move it, the one bringing it back the
 * third time gets it). Called from moveCard (server/utils/playTable) for every card move; kept in
 * the table's tally (`blinking`, `blinks`, by card id), so it survives a server restart. Handed out
 * at once (IMMEDIATE_TABLE_UNLOCKS, server/utils/immediateUnlocks).
 */

export const KITTEN_BLINKS = 3

export function noteBlink(table: PlayTable, actor: { key: string, name: string }, card: { id: string, token?: boolean }, from: string, to: string) {
  if (card.token || from === to || !table.stats || table.stats.endedAt !== undefined) return
  const state = tallyState(table)
  if (from === 'battlefield' && to === 'exile') {
    state.blinking = [...(state.blinking ?? []).filter(id => id !== card.id), card.id]
    return
  }
  if (from !== 'exile' || !state.blinking?.includes(card.id)) return
  state.blinking = state.blinking.filter(id => id !== card.id)
  if (to !== 'battlefield') return
  const blinks = state.blinks ??= {}
  blinks[card.id] = (blinks[card.id] ?? 0) + 1
  if (blinks[card.id]! >= KITTEN_BLINKS) noteTableUnlock(table, 'kitten', actor)
}
