import { isInLeagueScope, loadLeagueGameScope, loadLeagueInput } from './leagueGames'
import { grantUnlock } from './unlocks'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { compareGamesChronological } from '~/utils/league/engine'

/**
 * WHAT ARE WE IF NOT SLAVES TO THIS TORMENT? ('sylvanas_2', utils/unlocks): the first player to
 * sit down at a new table game (a pod launched in /play, play-socket `launch`, after the table was
 * saved) while their latest TORMENT_LASTS league games were all last places (as for FUCK YOU ALL:
 * a shared last place counts, not when everyone shares 1st; hidden games never count). Only in
 * the league's time (`isInLeagueScope` of now). Several at once: the first in the pod's order.
 * Granted at once. Never throws.
 */

export const TORMENT_LASTS = 8

let settled = false

type RawPlacement = { name?: string, placement?: number }

/** Whether the player's latest `count` games were all last places. */
export function lastPlaceStreak(games: ReadonlyArray<{ players?: RawPlacement[] }>, nameKey: string, count: number) {
  const own = games.filter(game => game.players?.some(player => player.name && normalizeDeckIdentityKey(player.name) === nameKey))
  if (own.length < count) return false
  return own.slice(-count).every((game) => {
    const players = game.players ?? []
    const last = Math.max(...players.map(player => player.placement ?? 0))
    const mine = players.find(player => player.name && normalizeDeckIdentityKey(player.name) === nameKey)
    return last > 1 && mine?.placement === last
  })
}

export function noteGameJoined(members: ReadonlyArray<{ key: string, name: string }>, now = Date.now()) {
  if (settled || !members.length) return
  void (async () => {
    if (!isInLeagueScope(now, await loadLeagueGameScope())) return
    const { input } = await loadLeagueInput()
    const games = [...input.rawGames as Array<{ gameId: string, date: string, players?: RawPlacement[] }>].sort(compareGamesChronological)
    const tormented = members.find(member => lastPlaceStreak(games, member.key, TORMENT_LASTS))
    if (!tormented) return
    settled = true
    await grantUnlock('sylvanas_2', { name: tormented.name, nameKey: tormented.key })
  })().catch((error) => {
    settled = false
    console.error('[unlocks] Could not check sylvanas_2', error)
  })
}
