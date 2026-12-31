import { noteTableUnlock } from './tableUnlocks'

/**
 * KARN (unlock 'karn', utils/unlocks): the first player to put their own commander into exile on
 * purpose at the Commander table: the commander's owner moves it there themselves, from any zone.
 * An opponent exiling it does not count. Called from moveCard (server/utils/playTable) for every
 * card move; noted on the table and handed out when the game is recorded (server/utils/tableUnlocks,
 * gameUnlocks).
 */
export function noteCommanderExile(
  table: Parameters<typeof noteTableUnlock>[0],
  actor: { key: string, name: string },
  card: { owner: string, commander?: boolean, token?: boolean },
  from: string,
  to: string,
) {
  if (to !== 'exile' || from === 'exile' || !card.commander || card.token || actor.key !== card.owner) return
  noteTableUnlock(table, 'karn', actor)
}
