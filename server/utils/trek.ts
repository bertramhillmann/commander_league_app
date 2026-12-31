import { Player } from '../models/Player'
import { isInLeagueScope, loadLeagueGameScope } from './leagueGames'
import { connectToDatabase } from './mongoose'
import { grantUnlock } from './unlocks'

/**
 * The Star Trek booster unlock (utils/unlocks), set TRK:
 * - 'trek_1': the first player to open a Star Trek booster, as a Looster or in their starting
 *   display. Checked after every write that can add one (checkTrekBoosters); the earliest
 *   opened booster wins.
 * - 'trek_2' (Engage!) is read off the table: server/utils/boardUnlocks.
 */

const TREK = 'trk'
const isTrek = (set: unknown) => typeof set === 'string' && set.trim().toLowerCase() === TREK

// Once a grant was tried (granted, or someone owns it already), nothing more to watch.
let boosterSettled = false

/** After a Looster was recorded or changed, or a starting-display booster added. Never throws. */
export async function checkTrekBoosters() {
  if (boosterSettled) return
  try {
    await connectToDatabase()
    // Only boosters opened in the league count (server/utils/leagueGames isInLeagueScope).
    const scope = await loadLeagueGameScope()
    const inScope = (value: unknown) => isInLeagueScope(value, scope)
    const trek = /^trk$/i
    const players = await Player.find({ $or: [
      { purchases: { $elemMatch: { set: trek } } },
      // Its first cards are in: a booster of it was opened.
      { 'initialSet.set': trek, 'initialSet.startedAt': { $ne: null } },
    ] }).select('name nameKey purchases.set purchases.date initialSet.set initialSet.startedAt').lean()
    const [first] = players
      .map(player => ({
        player,
        at: Math.min(
          ...(player.purchases ?? []).filter(purchase => isTrek(purchase.set) && inScope(purchase.date)).map(purchase => new Date(purchase.date).getTime()),
          isTrek(player.initialSet?.set) && inScope(player.initialSet?.startedAt) ? new Date(player.initialSet!.startedAt!).getTime() : Infinity,
        ),
      }))
      .filter(entry => Number.isFinite(entry.at))
      .sort((left, right) => left.at - right.at)
    if (!first) return
    boosterSettled = true
    await grantUnlock('trek_1', { name: first.player.name, nameKey: first.player.nameKey })
  } catch (error) {
    boosterSettled = false
    console.error('[unlocks] Star Trek booster check failed', error)
  }
}
