import { unlockOffers } from './unlockOffers'

/**
 * THE STANLEY PARABLE (unlock 'stanley'): 1 time in 100 an app load asks here (GET, notes the offer);
 * then the Narrator's chat leads the player through the app (composables/unlocks/useStanley) and the yellow
 * line through their cardpool (components/UI/StanleyTrail) claims it (POST), within an hour. The
 * script alone (two lines, five seconds of admiring, three pages) takes longer than `STANLEY_MIN_MS`.
 */
const STANLEY_MIN_MS = 10_000
const offers = unlockOffers('stanley', 60 * 60_000, STANLEY_MIN_MS)

export const offerStanley = (player: { nameKey: string }) => offers.offer(player)
export const claimStanley = (player: { name: string, nameKey: string }) => offers.claim(player)
