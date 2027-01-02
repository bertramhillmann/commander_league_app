import { unlockOffers } from './unlockOffers'

/**
 * THE GREAT DISTORTION (unlock 'kozilek'): 1 app load in 100 asks here (GET, notes the offer); then
 * letters go missing (composables/unlocks/useKozilek) and "kozilek" typed into the black box claims it (POST),
 * within an hour.
 */
const offers = unlockOffers('kozilek')

export const offerKozilek = (player: { nameKey: string }) => offers.offer(player)
export const claimKozilek = (player: { name: string, nameKey: string }) => offers.claim(player)
