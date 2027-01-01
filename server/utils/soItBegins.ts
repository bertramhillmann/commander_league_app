import { grantUnlock } from './unlocks'
import { leagueDayStart } from '~/utils/timeZone'

/** The day players open their starting sets, German time (fixed: the user's choice). Also IN THE BEGINNING... (richard). */
export const OPENING_DAY = '2027-01-09'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * SO IT BEGINS ('begins', utils/unlocks): the first player to choose their starting display
 * (POST /api/players/:name/initial-set/choose, after the choice is saved) from the starting set
 * opening day on, `OPENING_DAY` 00:00 German time. Choices made before it do not count; choosing
 * again later does. Granted at once. Never throws.
 */
export function noteDisplayChosen(player: { name: string, nameKey: string }, now = Date.now()) {
  if (settled || now < leagueDayStart(OPENING_DAY)) return
  settled = true
  grantUnlock('begins', player).catch((error) => {
    settled = false
    console.error('[unlocks] Could not hand out begins', error)
  })
}
