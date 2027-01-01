import { Player } from '../models/Player'
import { isInLeagueScope, loadLeagueGameScope } from './leagueGames'
import { connectToDatabase } from './mongoose'
import { grantUnlock } from './unlocks'

/**
 * YOU DIGGED TOO DEEP ('balrog', utils/unlocks): the first player to open their 50th Looster
 * (purchases of type 'looster' dated in the league, server/utils/leagueGames isInLeagueScope).
 * Loosters still waiting for their witness count, ones the witness declined do not; returned
 * ones are gone from the purchases. The player whose 50th is dated earliest wins. Checked after
 * a Looster is recorded (purchases.post) or imported (purchases/import.post). Never throws.
 */

export const BALROG_LOOSTERS = 50

let settled = false

export async function checkLoosterCount() {
  if (settled) return
  try {
    await connectToDatabase()
    const scope = await loadLeagueGameScope()
    const players = await Player.find({ 'purchases.type': 'looster' })
      .select('name nameKey purchases.type purchases.date purchases.witness.status').lean()
    const [first] = players
      .map((player) => {
        const dates = (player.purchases ?? [])
          .filter(purchase => purchase.type === 'looster' && purchase.witness?.status !== 'declined' && isInLeagueScope(purchase.date, scope))
          .map(purchase => new Date(purchase.date).getTime())
          .sort((left, right) => left - right)
        return { player, at: dates[BALROG_LOOSTERS - 1] ?? Infinity }
      })
      .filter(entry => Number.isFinite(entry.at))
      .sort((left, right) => left.at - right.at)
    if (!first) return
    settled = true
    await grantUnlock('balrog', { name: first.player.name, nameKey: first.player.nameKey })
  } catch (error) {
    settled = false
    console.error('[unlocks] Looster count check failed', error)
  }
}
