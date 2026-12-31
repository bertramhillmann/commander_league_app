import { Game } from '../models/Game'
import { filterGamesToScope, leagueScopeQuery, loadLeagueGameScope } from './leagueGames'
import { connectToDatabase } from './mongoose'
import { grantUnlock } from './unlocks'
import { TABLE_STATS_MIN_TABLE_GAMES } from '~/utils/tableStats'

/**
 * Data (unlock 'data', utils/unlocks): the first player to hover or click one of the
 * "At the Table" cards on /statistics (components/statistics/TableStatCards, which calls
 * POST /api/unlocks/data). Only once the cards are shown: TABLE_STATS_MIN_TABLE_GAMES league
 * games played at the table, counted like server/api/games/table-stats.
 */

// Once a grant was tried (granted, or someone owns it already), nothing more to watch.
let settled = false

export async function claimDataUnlock(player: { name: string, nameKey: string }) {
  if (settled) return false
  await connectToDatabase()
  const scope = await loadLeagueGameScope()
  const games = await Game.find(
    { hidden: { $ne: true }, playStats: { $exists: true }, ...leagueScopeQuery(scope) },
    { _id: 0, date: 1, 'players.name': 1 },
  ).lean()
  const shown = filterGamesToScope(games, scope).filter(game => game.players?.length).length >= TABLE_STATS_MIN_TABLE_GAMES
  if (!shown) return false
  settled = true
  try {
    return await grantUnlock('data', player)
  } catch (error) {
    settled = false
    throw error
  }
}
