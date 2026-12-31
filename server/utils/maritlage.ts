import { unlockOffers } from './unlockOffers'

/**
 * THE FORGOTTEN GOD (unlock 'maritlage'): on 1 dashboard visit in 100 (rolled in the browser,
 * pages/dashboard) the league's time bars are 20 ice markers instead (components/UI/MaritLageIce).
 * Showing them asks here first (GET), which notes the offer; breaking all 20 claims it (POST),
 * within an hour of the offer.
 */
const offers = unlockOffers('maritlage')

export const offerIce = (player: { nameKey: string }) => offers.offer(player)
export const breakIce = (player: { name: string, nameKey: string }) => offers.claim(player)
