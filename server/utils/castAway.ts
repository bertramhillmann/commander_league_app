import { noteTableUnlock } from './tableUnlocks'
import { isBasicLandCard, type PlayZone, type TableCard } from '~/utils/play'

/**
 * CAST AWAY ('wilson'): a player moves one of their own basic Islands (Snow-Covered too; no
 * token, not face down) from their own battlefield (they controlled it) into their graveyard, by
 * their own hand. Noted on the table (server/utils/tableUnlocks), handed out when the game is
 * recorded. Called from server/utils/playTable moveCard with the card as it was before the move.
 */

type Before = { from: PlayZone, controller: string, faceDown: boolean }

export function isBasicIsland(card: Pick<TableCard, 'name' | 'typeLine' | 'token'>) {
  if (card.token || !card.name || !isBasicLandCard({ name: card.name, typeLine: card.typeLine })) return false
  return card.typeLine ? /\bIsland\b/.test(card.typeLine) : /^(snow-covered )?island$/i.test(card.name.trim())
}

type NotedTable = Parameters<typeof noteTableUnlock>[0]

export function noteIslandDiscarded(table: NotedTable, actor: { key: string, name: string }, card: TableCard, before: Before, to: PlayZone) {
  if (before.from !== 'battlefield' || to !== 'graveyard' || before.faceDown) return
  if (actor.key !== card.owner || before.controller !== card.owner || !isBasicIsland(card)) return
  noteTableUnlock(table, 'wilson', actor)
}
