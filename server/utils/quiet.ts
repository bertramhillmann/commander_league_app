import { Unlock } from '../models/Unlock'
import { grantUnlock } from './unlocks'
import { onlinePlayers } from './onlinePlayers'
import { QUIET_SCRIPT_MS } from '~/utils/quiet'

/**
 * THE QUIET PLACE (unlock 'quiet', utils/quiet): on an app load or page change, 1 in 100, the browser
 * asks `offer`: with another player online, one of them is picked (their chat opens with the script,
 * in that browser only: composables/useQuiet). Answering (`answered`) forgets the offer; a claim
 * needs the whole script to have run (`QUIET_SCRIPT_MS`, a little less) and comes within 30 minutes.
 * Offers in memory.
 */
const QUIET_MS = 30 * 60_000
const offers = new Map<string, number>()

export async function offerQuiet(player: { nameKey: string }, now = Date.now()): Promise<string | null> {
  const others = onlinePlayers().filter(other => other.key !== player.nameKey)
  if (!others.length) return null
  if (await Unlock.exists({ key: 'quiet', ownerKey: { $ne: null } })) return null
  for (const [key, at] of offers) {
    if (now - at > QUIET_MS) offers.delete(key)
  }
  offers.set(player.nameKey, now)
  return others[Math.floor(Math.random() * others.length)]!.name
}

/** They answered: this time there is nothing to find. */
export function quietAnswered(player: { nameKey: string }) {
  offers.delete(player.nameKey)
}

export async function claimQuiet(player: { name: string, nameKey: string }, now = Date.now()) {
  const at = offers.get(player.nameKey)
  if (at === undefined || now - at > QUIET_MS || now - at < QUIET_SCRIPT_MS - 5000) return false
  offers.delete(player.nameKey)
  return await grantUnlock('quiet', player)
}
