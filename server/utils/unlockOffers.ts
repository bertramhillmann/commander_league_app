import { Unlock } from '../models/Unlock'
import { grantUnlock } from './unlocks'
import type { UnlockId } from '~/utils/unlocks'

/**
 * For unlocks the browser shows by chance (a roll) and the player then claims (a click): showing
 * asks `offer` first, which notes when; `claim` grants only within `ms` of that offer. Offers live
 * in memory (grep `unlockOffers(` for the unlocks using it). `minMs`: a claim sooner than that after
 * the offer is refused (the offer stays).
 */
export function unlockOffers(unlock: UnlockId, ms = 60 * 60_000, minMs = 0) {
  const offers = new Map<string, number>()
  return {
    /** Notes the offer, unless somebody owns it already. `allowed` adds the mechanic's own checks. */
    async offer(player: { nameKey: string }, allowed: () => boolean | Promise<boolean> = () => true, now = Date.now()) {
      if (await Unlock.exists({ key: unlock, ownerKey: { $ne: null } })) return false
      if (!await allowed()) return false
      for (const [key, at] of offers) {
        if (now - at > ms) offers.delete(key)
      }
      offers.set(player.nameKey, now)
      return true
    },
    /** Drops this player's offer: this time there is nothing to find. */
    forget(player: { nameKey: string }) {
      offers.delete(player.nameKey)
    },
    /** Grants it, if this player's offer is recent. */
    async claim(player: { name: string, nameKey: string }, now = Date.now()) {
      const at = offers.get(player.nameKey)
      if (at === undefined || now - at > ms || now - at < minMs) return false
      offers.delete(player.nameKey)
      return await grantUnlock(unlock, player)
    },
  }
}
