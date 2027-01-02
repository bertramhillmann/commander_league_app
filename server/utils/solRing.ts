import { unlockOffers } from './unlockOffers'
import { leagueToday } from '~/utils/timeZone'

/**
 * FIRST TURN SOL RING (unlock 'solring'): the first time a player opens the app on a day (German
 * time), the server rolls once for them: 1 in SOL_RING_CHANCE, their own picture is Sol Ring in
 * their browser (composables/unlocks/useSolRing) until they go AWAY or change the page. Clicking it claims
 * it, within an hour of the roll. One roll per player and day; in memory.
 */
const SOL_RING_CHANCE = 1 / 100
const rolled = new Map<string, string>()
const offers = unlockOffers('solring')

/** Their first visit today: whether the ring shows. */
export async function rollSolRing(player: { nameKey: string }, now = Date.now()) {
  const day = leagueToday(now)
  if (rolled.get(player.nameKey) === day) return false
  rolled.set(player.nameKey, day)
  if (Math.random() >= SOL_RING_CHANCE) return false
  return await offers.offer(player, undefined, now)
}

/** They clicked it. */
export const claimSolRing = (player: { name: string, nameKey: string }, now = Date.now()) => offers.claim(player, now)
