import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'
import { OPENING_DAY } from '../../utils/soItBegins'
import { leagueToday } from '~/utils/timeZone'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * IN THE BEGINNING... ('richard'): the card scanner read a card (components/scanner/CardScanner
 * `noteFirstScan`) on the starting set opening day, `OPENING_DAY`, German time (utils/timeZone).
 * Nobody scans that day: nobody gets it.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  if (leagueToday() !== OPENING_DAY) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('richard', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
