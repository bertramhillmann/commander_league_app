import { grantUnlock, unlockPlayerOf } from './unlocks'

/**
 * STILL HERE? ('stillhere'): the first player to stay in the app for 3 hours, away (connected,
 * the app in the background) for at most 1 hour of it in all. Sampled once a minute from
 * server/api/play-socket (online: the app in front or a game running; away: connected
 * otherwise). Being offline for more than 2 minutes (more than a reload) ends the stretch, and
 * so does a second hour away: the next one starts from there. Kept in memory: a server restart
 * starts every stretch over.
 */

export const STILL_HERE = { ONLINE_MS: 3 * 3_600_000, AWAY_MS: 3_600_000, GRACE_MS: 120_000 }

type Stretch = { start: number, away: number, last: number, offlineSince?: number }
const stretches = new Map<string, Stretch>()
let settled = false
let claiming = false

/** Once a minute: everyone connected, by nameKey, online or away. */
export function notePresenceTick(players: ReadonlyMap<string, 'online' | 'away'>, now = Date.now()) {
  if (settled) return
  for (const [key, stretch] of stretches) {
    if (players.has(key)) continue
    stretch.offlineSince ??= now
    if (now - stretch.offlineSince > STILL_HERE.GRACE_MS) stretches.delete(key)
  }
  for (const [key, presence] of players) {
    const stretch = stretches.get(key)
    if (!stretch) {
      stretches.set(key, { start: now, away: 0, last: now })
      continue
    }
    if (presence === 'away') stretch.away += now - stretch.last
    stretch.last = now
    stretch.offlineSince = undefined
    if (stretch.away > STILL_HERE.AWAY_MS) {
      stretches.set(key, { start: now, away: 0, last: now })
      continue
    }
    if (now - stretch.start >= STILL_HERE.ONLINE_MS && !claiming) {
      claiming = true
      unlockPlayerOf({ user: key, userKey: key })
        .then(player => grantUnlock('stillhere', player))
        // Theirs now, or someone's already: either way nothing more to do.
        .then(() => {
          settled = true
          stretches.clear()
        })
        .catch(error => console.error('[unlocks] Could not hand out stillhere', error))
        .finally(() => { claiming = false })
    }
  }
}
