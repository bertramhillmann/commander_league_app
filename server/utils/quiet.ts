import { unlockOffers } from './unlockOffers'
import { onlinePlayers } from './onlinePlayers'
import { QUIET_SCRIPT_MS } from '~/utils/quiet'

/**
 * THE QUIET PLACE (unlock 'quiet', utils/quiet): on an app load or page change, 1 in 100, the browser
 * asks `offer`: with another player online, one of them is picked (their chat opens with the script,
 * in that browser only: composables/unlocks/useQuiet). Answering (`answered`) forgets the offer; a claim
 * needs the whole script to have run (`QUIET_SCRIPT_MS`, a little less) and comes within 30 minutes.
 * Offers in memory.
 */
const offers = unlockOffers('quiet', 30 * 60_000, QUIET_SCRIPT_MS - 5000)

/** Notes the offer and picks the player who seems to write; null when nobody else is online or it is owned. */
export async function offerQuiet(player: { nameKey: string }, now = Date.now()): Promise<string | null> {
  const others = onlinePlayers().filter(other => other.key !== player.nameKey)
  if (!others.length || !await offers.offer(player, undefined, now)) return null
  return others[Math.floor(Math.random() * others.length)]!.name
}

/** They answered: this time there is nothing to find. */
export const quietAnswered = (player: { nameKey: string }) => offers.forget(player)

export const claimQuiet = (player: { name: string, nameKey: string }, now = Date.now()) => offers.claim(player, now)
