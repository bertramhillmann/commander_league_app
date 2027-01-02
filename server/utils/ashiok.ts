import { unlockOffers } from './unlockOffers'
import { isNightmareHour } from '~/utils/ashiok'

/**
 * NIGHTMARE WEAVER (unlock 'ashiok'): between midnight and 3 am German time, 1 visit in 10 of the
 * game list (pages/gameList, composables/unlocks/useNightmare) shows Ashiok instead of one game's winning
 * commander. Showing it asks here first (GET, notes the offer: only in those hours and while the
 * icon is free); clicking that game claims it (POST) after two seconds of black mist, within an hour.
 */
const offers = unlockOffers('ashiok')

export const offerNightmare = (player: { nameKey: string }) => offers.offer(player, () => isNightmareHour())
export const claimNightmare = (player: { name: string, nameKey: string }) => offers.claim(player)
