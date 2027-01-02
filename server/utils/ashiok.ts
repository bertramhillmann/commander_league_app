import { unlockOffers } from './unlockOffers'
import { leagueTimeOf } from '~/utils/timeZone'

/**
 * NIGHTMARE WEAVER (unlock 'ashiok'): between midnight and 3 am German time, 1 visit in 10 of the
 * game list (pages/gameList, composables/useNightmare) shows Ashiok instead of one game's winning
 * commander. Showing it asks here first (GET, notes the offer: only in those hours and while the
 * icon is free); clicking that game claims it (POST) after two seconds of black mist, within an hour.
 */
export const NIGHTMARE_UNTIL = '03:00'
const offers = unlockOffers('ashiok')

/** Whether the clock in Germany is between 00:00 and 02:59. */
export const isNightmareHour = (now = Date.now()) => {
  const time = leagueTimeOf(now)
  return Boolean(time) && time < NIGHTMARE_UNTIL
}

export const offerNightmare = (player: { nameKey: string }) => offers.offer(player, () => isNightmareHour())
export const claimNightmare = (player: { name: string, nameKey: string }) => offers.claim(player)
