import { grantUnlock } from './unlocks'
import { leagueTimeOf } from '~/utils/timeZone'

/**
 * THAT'S INTERESTING... ('el'): the first player seen looking at the app between 4 and 5 am,
 * German time (utils/timeZone). Seen as for Myspace Tom (server/utils/tom): the lobby's presence
 * while the app is in front, and a table's ping (server/api/play-socket).
 */

let settled = false
let claiming = false

export function noticeEarlyHour(playerKey: string, playerName: string, now = Date.now()) {
  if (settled || claiming || !playerKey || !leagueTimeOf(now).startsWith('04:')) return
  claiming = true
  grantUnlock('el', { name: playerName, nameKey: playerKey })
    // Theirs now, or someone's already: either way nothing more to do.
    .then(() => { settled = true })
    .catch(error => console.error('[unlocks] Could not hand out el', error))
    .finally(() => { claiming = false })
}
