import { unlockOffers } from './unlockOffers'

/**
 * THE FOURTH WALL (utils/deadpool): his chat opening asks here first (GET), which notes the offer;
 * when he has unlocked himself in the terminal, the claim (POST) is granted within an hour of it.
 */
const offers = unlockOffers('deadpool')

export const offerDeadpool = (player: { nameKey: string }) => offers.offer(player)
export const claimDeadpool = (player: { name: string, nameKey: string }) => offers.claim(player)
