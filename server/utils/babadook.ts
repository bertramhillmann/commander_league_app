import { unlockOffers } from './unlockOffers'
import { BABADOOK_IGNORE_MS } from '~/utils/babadook'

/**
 * WHY CAN'T YOU BE NORMAL?! (unlock 'babadook'): 1 app load in 100 asks here (GET, notes the offer);
 * then his verses fill text fields (composables/unlocks/useBabadook) and, once he showed, three minutes of
 * not clicking him claim it (POST): not sooner than that after the offer, within three hours.
 */
const offers = unlockOffers('babadook', 3 * 60 * 60_000, BABADOOK_IGNORE_MS - 5_000)

export const offerBabadook = (player: { nameKey: string }) => offers.offer(player)
export const claimBabadook = (player: { name: string, nameKey: string }) => offers.claim(player)
