import { Unlock } from '../models/Unlock'
import { grantUnlock } from './unlocks'
import { leagueToday } from '~/utils/timeZone'

/**
 * FIRST TURN SOL RING (unlock 'solring'): the first time a player opens the app on a day (German
 * time), the server rolls once for them: 1 in SOL_RING_CHANCE, their own picture is Sol Ring in
 * their browser (composables/useSolRing) until they go AWAY or change the page. Clicking it claims
 * it, within SOL_RING_OFFER_MS of the roll. One roll per player and day; in memory.
 */
const SOL_RING_CHANCE = 1 / 100
const SOL_RING_OFFER_MS = 60 * 60_000
const rolled = new Map<string, string>()
const offers = new Map<string, number>()

/** Their first visit today: whether the ring shows. */
export async function rollSolRing(player: { nameKey: string }, now = Date.now()) {
  const day = leagueToday(now)
  if (rolled.get(player.nameKey) === day) return false
  rolled.set(player.nameKey, day)
  if (Math.random() >= SOL_RING_CHANCE) return false
  if (await Unlock.exists({ key: 'solring', ownerKey: { $ne: null } })) return false
  offers.set(player.nameKey, now)
  return true
}

/** They clicked it. */
export async function claimSolRing(player: { name: string, nameKey: string }, now = Date.now()) {
  const at = offers.get(player.nameKey)
  if (at === undefined || now - at > SOL_RING_OFFER_MS) return false
  offers.delete(player.nameKey)
  return await grantUnlock('solring', player)
}
