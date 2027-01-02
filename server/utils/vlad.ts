import { Unlock } from '../models/Unlock'
import { grantUnlock } from './unlocks'
import { leagueTimeOf } from '~/utils/timeZone'
import { isVladNight } from '~/utils/vlad'

/**
 * LET THE RIGHT ONE IN (unlock 'dracula', utils/vlad): on a page change at night (00:00–03:59 German
 * time) 1 in 100 the browser asks `offer` (notes the time, refuses once somebody owns it or by day);
 * then Vlad writes (composables/useVlad). Letting him in (`letIn`) forgets the offer; clicking
 * Thirst for Discovery in his cardpool (`claim`) grants it, within an hour of the offer and not
 * sooner than `VLAD_MIN_MS` (his lines alone take longer). Offers in memory.
 */
const VLAD_MS = 60 * 60_000
const VLAD_MIN_MS = 10_000
const offers = new Map<string, number>()

export async function offerVlad(player: { nameKey: string }, now = Date.now()) {
  if (!isVladNight(leagueTimeOf(now))) return false
  if (await Unlock.exists({ key: 'dracula', ownerKey: { $ne: null } })) return false
  for (const [key, at] of offers) {
    if (now - at > VLAD_MS) offers.delete(key)
  }
  offers.set(player.nameKey, now)
  return true
}

/** He was let in: this time there is nothing to find. */
export function letVladIn(player: { nameKey: string }) {
  offers.delete(player.nameKey)
}

export async function claimVlad(player: { name: string, nameKey: string }, now = Date.now()) {
  const at = offers.get(player.nameKey)
  if (at === undefined || now - at > VLAD_MS || now - at < VLAD_MIN_MS) return false
  offers.delete(player.nameKey)
  return await grantUnlock('dracula', player)
}
