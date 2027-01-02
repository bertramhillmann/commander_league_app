import { leagueTimeOf } from '~/utils/timeZone'

/** NIGHTMARE WEAVER (unlock 'ashiok'): the hours it can happen, German time, 00:00 to 02:59. */
export const NIGHTMARE_UNTIL = '03:00'

export const isNightmareHour = (now = Date.now()) => {
  const time = leagueTimeOf(now)
  return Boolean(time) && time < NIGHTMARE_UNTIL
}
