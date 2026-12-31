import { unlockOffers } from './unlockOffers'

/**
 * LLANOWAR ELVES (unlock 'elves'): 1 time in 150 a cardpool's colour filters show a second green
 * mana symbol (components/players/CardpoolFilters). Showing it asks here (GET, notes the offer);
 * clicking it claims it (POST), within an hour.
 */
const offers = unlockOffers('elves')

export const offerElves = (player: { nameKey: string }) => offers.offer(player)
export const claimElves = (player: { name: string, nameKey: string }) => offers.claim(player)
