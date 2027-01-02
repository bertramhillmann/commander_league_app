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
 * - DARK RITUAL ('darkritual'): RULES.RITUAL_SWAMPS basic Swamps tapped (`swampsTapped`), counted the same way.
 * - SKULLCLAMP ('skullclamp'): RULES.CLAMP_TOKENS creature tokens removed from the battlefield
 *   (`tokensDeleted`: deleted, or moved off it by the player), counted the same way.
 * - OPPOSITION AGENT ('opposition'): RULES.OPPOSITION_SEARCHES library searches (`searches`), counted the same way.
 * Not for a table whose counting began mid-game, as its counts are not saved either. The game
 * rules stay: what is missed here is still handed out when the game is recorded.
 */

const HISTORY_MS = 5 * 60_000

// The counts summed over the league's games and the unlock each one brings.
const LEAGUE_COUNTS = [
  { field: 'landsTapped', id: 'nissa', goal: RULES.NISSA_TAPPED },
  { field: 'swampsTapped', id: 'darkritual', goal: RULES.RITUAL_SWAMPS },
  { field: 'tokensDeleted', id: 'skullclamp', goal: RULES.CLAMP_TOKENS },
  { field: 'searches', id: 'opposition', goal: RULES.OPPOSITION_SEARCHES },
] as const
type LeagueField = typeof LEAGUE_COUNTS[number]['field']

// Those counts in the league's recorded games, by field and player key.
let history: { at: number, totals: Record<LeagueField, Map<string, number>> } | null = null
let loading = false

function loadHistory() {
  if (loading) return
  loading = true
  void (async () => {
    await connectToDatabase()
    const scope = await loadLeagueGameScope()
    const games = await Game.find({ hidden: { $ne: true }, ...leagueScopeQuery(scope) })
      .select(['date', 'players.name', ...LEAGUE_COUNTS.map(count => `players.playStats.${count.field}`), '-_id'].join(' '))
      .lean<Array<{ date?: unknown, players?: Array<{ name?: string, playStats?: Partial<Record<LeagueField, number | null>> }> }>>()
    const totals = Object.fromEntries(LEAGUE_COUNTS.map(count => [count.field, new Map<string, number>()])) as Record<LeagueField, Map<string, number>>
    for (const game of filterGamesToScope(games, scope)) {
      for (const player of game.players ?? []) {
        if (!player.name) continue
        const key = normalizeDeckIdentityKey(player.name)
        for (const { field } of LEAGUE_COUNTS) {
          const value = player.playStats?.[field] ?? 0
          if (value) totals[field].set(key, (totals[field].get(key) ?? 0) + value)
        }
      }
    }
    history = { at: Date.now(), totals }
  })()
    .catch(error => console.error('[unlocks] League table counts could not be read', error))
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
    for (const { field, id, goal } of LEAGUE_COUNTS) {
      const count = own[field]
      if (!count) continue
      if (!history || now - history.at > HISTORY_MS) loadHistory()
      if (history && (history.totals[field].get(seat.key) ?? 0) + count >= goal) noteTableUnlock(table, id, seat)
    }
  }
}
