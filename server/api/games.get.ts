import { connectToDatabase } from '../utils/mongoose'
import { Game } from '../models/Game'
import { getPlayerSession, isAdminUser } from '../utils/playerAuth'
import { filterGamesToScope, leagueScopeQuery, loadLeagueGameScope } from '../utils/leagueGames'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const session = getPlayerSession(event)
  const isAdmin = Boolean(session && isAdminUser(config.admins, session.user))
  const query = getQuery(event)
  const includeHidden = isAdmin && String(query.includeHidden ?? '') === '1'
  const hiddenOnly = isAdmin && String(query.hiddenOnly ?? '') === '1'
  // Games outside the league window (or the demo league) are left out, except for
  // the admin JSON export, which backs up every game.
  const allLeagues = isAdmin && String(query.allLeagues ?? '') === '1'
  // Decklists are ~95% of the payload and the league views never read them;
  // only the admin JSON export asks for them.
  const includeDecklists = String(query.includeDecklists ?? '') === '1'
  const afterId = String(query.afterId ?? '').trim()
  const afterGameId = /^G\d+$/.test(afterId) ? afterId : ''

  await connectToDatabase()
  const scope = allLeagues ? null : await loadLeagueGameScope()
  const filter: Record<string, unknown> = hiddenOnly
    ? { hidden: true }
    : includeHidden ? {} : { hidden: { $ne: true } }
  if (afterGameId) {
    filter.gameId = { $gt: afterGameId }
  }
  if (scope) Object.assign(filter, leagueScopeQuery(scope))
  const projection = includeDecklists ? {} : { 'players.decklist': 0 }
  const games = await Game.find(filter, projection).sort({ gameId: 1 }).lean()
  return scope ? filterGamesToScope(games, scope) : games
})
