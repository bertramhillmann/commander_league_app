import { grantUnlock } from './unlocks'
import { leagueTimeOf } from '~/utils/timeZone'

/**
 * DON'T FEED THEM AFTER MIDNIGHT ('gremlin'): the first player to buy a Looster in the app between
 * 0:00 and 0:05 at night, German time (0:05 itself is too late): the moment they register it
 * (server/api/players/[playerName]/purchases.post.ts), not the purchase date they give, which
 * holds only a day. Their own purchase: an admin recording one for someone else does not count.
 */

let settled = false
let claiming = false

export const isAfterMidnight = (now: number) => {
  const time = leagueTimeOf(now)
  return time >= '00:00' && time < '00:05'
}

export function noteLooster(player: { name: string, nameKey: string }, now = Date.now()) {
  if (settled || claiming || !player.nameKey || !isAfterMidnight(now)) return
  claiming = true
  grantUnlock('gremlin', player)
    // Theirs now, or someone's already: either way nothing more to do.
    .then(() => { settled = true })
    .catch(error => console.error('[unlocks] Could not hand out gremlin', error))
    .finally(() => { claiming = false })
}
