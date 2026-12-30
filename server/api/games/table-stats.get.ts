import { connectToDatabase } from '../../utils/mongoose'
import { Game } from '../../models/Game'
import { filterGamesToScope, leagueScopeQuery, loadLeagueGameScope } from '../../utils/leagueGames'

/**
 * The league's games played on the online table, with what the table recorded (see utils/tableStats):
 * turn order, eliminations, commander damage, cards drawn, zone times and game length.
 * Same scope as /api/games (league window or demo year); hidden games are left out.
 */
export default defineEventHandler(async () => {
  await connectToDatabase()
  const scope = await loadLeagueGameScope()
  const games = await Game.find(
    { hidden: { $ne: true }, playStats: { $exists: true }, ...leagueScopeQuery(scope) },
    {
      _id: 0,
      gameId: 1,
      date: 1,
      playStats: 1,
      'players.name': 1,
      'players.commander': 1,
      'players.placement': 1,
      'players.eliminatedBy': 1,
      'players.commanderCasts': 1,
      'players.playStats': 1,
    },
  ).sort({ gameId: 1 }).lean()
  return filterGamesToScope(games, scope)
})
