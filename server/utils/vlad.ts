import { unlockOffers } from './unlockOffers'
import { leagueTimeOf } from '~/utils/timeZone'
import { isVladNight } from '~/utils/vlad'

/**
 * LET THE RIGHT ONE IN (unlock 'dracula', utils/vlad): on a page change at night (00:00–03:59 German
 * time) 1 in 100 the browser asks `offer` (notes the time, refuses once somebody owns it or by day);
 * then Vlad writes (composables/unlocks/useVlad). Letting him in (`letIn`) forgets the offer; clicking
 * Thirst for Discovery in his cardpool (`claim`) grants it, within an hour of the offer and not
 * sooner than 10 s (his lines alone take longer). Offers in memory.
 */
const offers = unlockOffers('dracula', 60 * 60_000, 10_000)

export const offerVlad = (player: { nameKey: string }, now = Date.now()) => offers.offer(player, () => isVladNight(leagueTimeOf(now)), now)

/** He was let in: this time there is nothing to find. */
export const letVladIn = (player: { nameKey: string }) => offers.forget(player)

export const claimVlad = (player: { name: string, nameKey: string }, now = Date.now()) => offers.claim(player, now)
