import { isCreature } from './boardUnlocks'
import { tallyState } from './playTally'
import type { PlayTable } from './playTable'
import { noteTableUnlock } from './tableUnlocks'

/**
 * LILIANA VESS (unlock 'liliana', utils/unlocks): the first player to move 13 creature cards from
 * their own graveyard straight onto the battlefield in one table game (the player moving it owns
 * it; a creature by its front face's type line). Called from moveCard (server/utils/playTable)
 * for every card move; the count is kept in the table's tally (`reanimated`), so it survives a
 * server restart. Noted on the table and handed out when the game is recorded
 * (server/utils/tableUnlocks, gameUnlocks).
 *
 * SORIN MARKOV (unlock 'sorin') is noted here too: the first player to move a commander (any
 * player's) from the graveyard straight back onto the battlefield.
 */

export const REANIMATED = 13

export function noteReanimation(
  table: PlayTable,
  actor: { key: string, name: string },
  card: { owner: string, name?: string, typeLine?: string, token?: boolean, commander?: boolean },
  from: string,
  to: string,
) {
  if (from !== 'graveyard' || to !== 'battlefield' || card.token) return
  if (card.commander) noteTableUnlock(table, 'sorin', actor)
  if (actor.key !== card.owner) return
  if (!isCreature({ ...card, faceDown: false, transformed: false } as Parameters<typeof isCreature>[0])) return
  if (!table.stats || table.stats.endedAt !== undefined) return
  const counts = tallyState(table).reanimated ??= {}
  counts[actor.key] = (counts[actor.key] ?? 0) + 1
  if (counts[actor.key]! >= REANIMATED) noteTableUnlock(table, 'liliana', actor)
}
