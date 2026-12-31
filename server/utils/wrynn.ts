import { noteTableUnlock } from './tableUnlocks'

/**
 * ANDUIN WRYNN ('wrynn', utils/unlocks): a player plays their own commander from the command zone
 * (onto the stack or straight onto the battlefield) whose color identity is white alone. Called
 * from moveCard (server/utils/playTable); noted on the table, handed out when it is recorded.
 */

type Card = { owner: string, commander?: boolean, token?: boolean, colorIdentity?: string[] }

export function isMonoWhite(card: Card) {
  return card.colorIdentity?.length === 1 && card.colorIdentity[0]!.toUpperCase() === 'W'
}

export function noteWhiteCommander(
  table: Parameters<typeof noteTableUnlock>[0],
  actor: { key: string, name: string },
  card: Card,
  from: string,
  to: string,
) {
  if (from !== 'command' || (to !== 'stack' && to !== 'battlefield')) return
  if (!card.commander || card.token || card.owner !== actor.key || !isMonoWhite(card)) return
  noteTableUnlock(table, 'wrynn', actor)
}
