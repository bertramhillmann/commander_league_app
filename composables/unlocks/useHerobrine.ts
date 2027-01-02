import { isUnlockFound } from '~/composables/unlocks/useUnlocks'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { leagueTimeOf } from '~/utils/timeZone'

/**
 * THE MISSING PLAYER (unlock 'herobrine', server/api/unlocks/herobrine.post.ts). At night
 * (`NIGHT_FROM` to `NIGHT_TO`, German time), 1 in `CARD_CHANCE` times /players' carousel
 * (components/players/PlayerCarousel) holds one card more, at a random place: Herobrine, every
 * value "???". Clicking it tells the server and closes the tab; the next time the app opens
 * (composables/unlocks/useHerobrine `useHerobrineReturn`, app.vue) the unlock follows.
 */

const NIGHT_FROM = '22:00'
const NIGHT_TO = '04:00'
const CARD_CHANCE = 1 / 50
// This browser saw him leave: whose app to finish it in, once it opens again.
const VANISHED_KEY = 'lcl-herobrine'

const isNight = () => {
  const time = leagueTimeOf(Date.now())
  return Boolean(time) && (time >= NIGHT_FROM || time < NIGHT_TO)
}

/** Where his card goes among `count` cards, or null when he is not there this time. Rolled once per carousel. */
export function rollHerobrine(count: number): number | null {
  if (import.meta.server || isUnlockFound('herobrine') || !isNight() || Math.random() >= CARD_CHANCE) return null
  return Math.floor(Math.random() * (count + 1))
}

/** His card was clicked: the tab closes. Where the browser will not close it, the app is gone from it all the same. */
export async function vanishWithHerobrine(playerKey: string) {
  try {
    const answer = await $fetch<{ ok: boolean }>('/api/unlocks/herobrine', { method: 'POST', body: { step: 'vanish' }, keepalive: true })
    if (answer.ok) localStorage.setItem(VANISHED_KEY, playerKey)
  } catch {}
  window.close()
  // Only tabs opened by a script may close themselves.
  setTimeout(() => window.location.replace('about:blank'), 150)
}

/** On opening the app: finishes it for whoever saw him leave in this browser. */
export function useHerobrineReturn() {
  if (import.meta.server) return
  const { user } = useAuth()
  watch(user, (signedIn) => {
    let vanished: string | null = null
    try {
      vanished = localStorage.getItem(VANISHED_KEY)
    } catch {}
    // Someone else saw him in this browser: theirs to finish.
    if (!signedIn || !vanished || vanished !== normalizeDeckIdentityKey(signedIn)) return
    void $fetch('/api/unlocks/herobrine', { method: 'POST', body: { step: 'return' } })
      .then(() => localStorage.removeItem(VANISHED_KEY))
      .catch(() => {})
  }, { immediate: true })
}
