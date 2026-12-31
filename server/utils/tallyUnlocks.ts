import { Game } from '../models/Game'
import { connectToDatabase } from './mongoose'
import { filterGamesToScope, leagueScopeQuery, loadLeagueGameScope } from './leagueGames'
import { RULES } from './gameUnlocks'
import { noteTableUnlock } from './tableUnlocks'
import type { PlayTable } from './playTable'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/**
 * Game rules (server/utils/gameUnlocks) the user wants handed out while the game runs, read off
 * the table's own counts after every action (applyTableAction, server/utils/playTable) and noted
 * like any table unlock, which hands them out at once (server/utils/immediateUnlocks):
 * - JACE BELEREN ('jace'): RULES.JACE_DRAWN cards drawn in this game (`stats.drawn`).
 * - MOB BOSS ('krenko'): RULES.KRENKO_TOKENS tokens created in this game (`tokensCreated`).
 * - NISSA REVANE ('nissa'): RULES.NISSA_TAPPED lands tapped over the league's recorded games
 *   (as the game rule counts them, re-read every few minutes) and this one.
 * Not for a table whose counting began mid-game, as its counts are not saved either. The game
 * rules stay: what is missed here is still handed out when the game is recorded.
 */

const HISTORY_MS = 5 * 60_000

// Lands tapped in the league's recorded games, by player key.
let history: { at: number, tapped: Map<string, number> } | null = null
let loading = false

function loadHistory() {
  if (loading) return
  loading = true
  void (async () => {
    await connectToDatabase()
    const scope = await loadLeagueGameScope()
    const games = await Game.find({ hidden: { $ne: true }, ...leagueScopeQuery(scope) })
      .select('date players.name players.playStats.landsTapped -_id')
      .lean<Array<{ date?: unknown, players?: Array<{ name?: string, playStats?: { landsTapped?: number | null } }> }>>()
    const tapped = new Map<string, number>()
    for (const game of filterGamesToScope(games, scope)) {
      for (const player of game.players ?? []) {
        if (!player.name) continue
        const key = normalizeDeckIdentityKey(player.name)
        tapped.set(key, (tapped.get(key) ?? 0) + (player.playStats?.landsTapped ?? 0))
      }
    }
    history = { at: Date.now(), tapped }
  })()
    .catch(error => console.error('[unlocks] Lands tapped could not be read', error))
    .finally(() => { loading = false })
}

export function noteTallyUnlocks(table: PlayTable, now = Date.now()) {
  const stats = table.stats
  if (!stats || stats.endedAt !== undefined || stats.partial) return
  const tallies = stats.tally && !stats.tally.partial ? stats.tally.players : undefined
  for (const seat of table.players) {
    if ((stats.drawn[seat.key] ?? 0) >= RULES.JACE_DRAWN) noteTableUnlock(table, 'jace', seat)
    const own = tallies?.[seat.key]
    if (!own) continue
    if (own.tokensCreated >= RULES.KRENKO_TOKENS) noteTableUnlock(table, 'krenko', seat)
    if (!own.landsTapped) continue
    if (!history || now - history.at > HISTORY_MS) loadHistory()
    if (history && (history.tapped.get(seat.key) ?? 0) + own.landsTapped >= RULES.NISSA_TAPPED) noteTableUnlock(table, 'nissa', seat)
  }
}
