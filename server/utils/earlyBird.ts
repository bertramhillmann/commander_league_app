import { grantUnlock } from './unlocks'
import { leagueTimeOf } from '~/utils/timeZone'
import type { UnlockId } from '~/utils/unlocks'

/**
 * Unlocks for being seen looking at the app at a certain time of night, German time
 * (utils/timeZone). Seen as for Myspace Tom (server/utils/tom): the lobby's presence while the app
 * is in front, and a table's ping (server/api/play-socket).
 * - THAT'S INTERESTING... ('el'): between 4 and 5 am.
 * - I AM THE NIGHT ('batman'): between 3:00 and 3:03 am (3:03 itself is too late).
 */
export const NIGHT_WINDOWS: ReadonlyArray<{ id: UnlockId, from: string, to: string }> = [
  { id: 'el', from: '04:00', to: '05:00' },
  { id: 'batman', from: '03:00', to: '03:03' },
]

const settled = new Set<UnlockId>()
const claiming = new Set<UnlockId>()

export function noticeEarlyHour(playerKey: string, playerName: string, now = Date.now()) {
  if (!playerKey) return
  const time = leagueTimeOf(now)
  for (const { id, from, to } of NIGHT_WINDOWS) {
    if (settled.has(id) || claiming.has(id) || time < from || time >= to) continue
    claiming.add(id)
    grantUnlock(id, { name: playerName, nameKey: playerKey })
      // Theirs now, or someone's already: either way nothing more to do.
      .then(() => { settled.add(id) })
      .catch(error => console.error('[unlocks] Could not hand out', id, error))
      .finally(() => { claiming.delete(id) })
  }
}
