import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatPlayerName } from '~/utils/playerNames'
import { leagueToday } from '~/utils/timeZone'
import { isUnlockFound } from '~/composables/unlocks/useUnlocks'
import { iconUrl } from '~/composables/usePlayerIcons'
import { solRingKey } from '~/composables/unlocks/useSolRingState'

/**
 * FIRST TURN SOL RING (unlock 'solring', server/utils/solRing): on the day's first visit the server
 * may say the ring shows: then the player's own picture, everywhere (usePlayerIcons), is Sol Ring,
 * in this browser only, until they change the page or the app goes AWAY. A click on such a picture
 * claims it. Started in app.vue.
 */
const DAY_KEY = 'lcl-solring'

export function useSolRing() {
  if (import.meta.server) return
  const route = useRoute()
  const { user } = useAuth()

  function end() {
    solRingKey.value = ''
  }

  // Asked once per player and day from this browser; the server rolls once per player and day.
  watch(user, async (name) => {
    if (!name) return end()
    const key = normalizeDeckIdentityKey(formatPlayerName(name))
    const day = leagueToday()
    const storeKey = `${DAY_KEY}:${key}`
    try {
      if (localStorage.getItem(storeKey) === day) return
      localStorage.setItem(storeKey, day)
    } catch {
      return
    }
    if (isUnlockFound('solring')) return
    try {
      const { ring } = await $fetch<{ ring: boolean }>('/api/unlocks/solring', { method: 'POST', body: { step: 'roll' } })
      if (ring && document.visibilityState === 'visible') solRingKey.value = key
    } catch {
      // Not today.
    }
  }, { immediate: true })

  watch(() => route.path, end)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') end()
  })

  // Any picture of it, wherever it is shown.
  document.addEventListener('click', (event) => {
    if (!solRingKey.value) return
    const target = event.target instanceof Element ? event.target.closest('img') : null
    const ring = iconUrl('solring')
    if (!target || !ring || target.src !== new URL(ring, location.href).href) return
    end()
    void $fetch('/api/unlocks/solring', { method: 'POST', body: { step: 'claim' } }).catch(() => {})
  }, true)
}
