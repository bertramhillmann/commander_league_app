import { Game } from '../models/Game'
import { Unlock } from '../models/Unlock'
import { filterGamesToScope, leagueScopeQuery, loadLeagueGameScope } from './leagueGames'
import { connectToDatabase } from './mongoose'

/**
 * WE ALL FLOAT DOWN HERE ('pennywise', utils/unlocks): at the end of the game list (all of it
 * shown, no filter) a red balloon floats over the footer, tied to it (components/games/
 * GameListBalloon). The first player to click it gets the unlock. Only while the list holds
 * PENNYWISE_GAMES league games or more (counted like GET /api/games) and the icon is still free.
 */

export const PENNYWISE_GAMES = 30

/** League games in the game list, as everyone sees it (no hidden ones). */
export async function leagueGameCount() {
  await connectToDatabase()
  const scope = await loadLeagueGameScope()
  const games = await Game.find({ hidden: { $ne: true }, ...leagueScopeQuery(scope) }, { _id: 0, date: 1, gameId: 1 }).lean()
  return filterGamesToScope(games, scope).length
}

/** Whether the balloon is there to find. */
export async function balloonFloats() {
  if (await Unlock.exists({ key: 'pennywise', ownerKey: { $ne: null } })) return false
  return await leagueGameCount() >= PENNYWISE_GAMES
}
