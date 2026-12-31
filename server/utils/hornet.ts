import { unlockOffers } from './unlockOffers'

/**
 * HORNET QUEEN (unlock 'hornet'): 1 page load in 250 (not at a table) a hornet flies over the page
 * (components/UI/HornetSwarm); each one clicked becomes four; at HORNET_COUNT the swarm is gone and
 * the player claims it. Showing asks here (GET, notes the offer); the claim (POST) within an hour.
 */
const offers = unlockOffers('hornet')

export const offerHornet = (player: { nameKey: string }) => offers.offer(player)
export const claimHornet = (player: { name: string, nameKey: string }) => offers.claim(player)
