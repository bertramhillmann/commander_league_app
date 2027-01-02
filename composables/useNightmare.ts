import { iconUrl } from '~/composables/usePlayerIcons'
import { leagueTimeOf } from '~/utils/timeZone'

/**
 * NIGHTMARE WEAVER (unlock 'ashiok', utils/unlocks): between midnight and 3 am German time, 1 visit
 * in `NIGHTMARE_CHANCE` of the game list (pages/gameList) shows Ashiok's picture instead of one
 * game's winning commander (components/games/game `nightmare`), a game among those rendered when
 * the list has loaded. The server notes the offer first (GET /api/unlocks/ashiok: the hour, the
 * icon still free). Clicking that game clouds the screen in black mist for `MIST_MS`
 * (components/UI/NightmareMist), then claims it (POST, within an hour of the offer). Once per visit;
 * gone as soon as anybody finds it.
 */
const NIGHTMARE_CHANCE = 1 / 10
const NIGHTMARE_UNTIL = '03:00'
export const MIST_MS = 2000

export function useNightmare() {
  const gameId = ref<string | null>(null)
  const misting = ref(false)
  let rolled = false

  /** The game showing Ashiok, while nobody owns the icon. */
  const nightmareGameId = computed(() => (gameId.value && !isUnlockFound('ashiok') ? gameId.value : null))

  /** Rolled once per visit, with the games shown when the list has loaded. */
  async function rollNightmare(gameIds: readonly string[]) {
    if (rolled || import.meta.server) return
    rolled = true
    if (!useAuth().user.value || isUnlockFound('ashiok') || !gameIds.length || !iconUrl('ashiok')) return
    const time = leagueTimeOf(Date.now())
    if (!time || time >= NIGHTMARE_UNTIL || Math.random() >= NIGHTMARE_CHANCE) return
    try {
      const { free } = await $fetch<{ free: boolean }>('/api/unlocks/ashiok')
      if (free) gameId.value = gameIds[Math.floor(Math.random() * gameIds.length)] ?? null
    } catch {}
  }

  /** A game was clicked: true when it was Ashiok's (the mist starts, nothing else should open). */
  function enterNightmare(clicked: string) {
    if (clicked !== nightmareGameId.value || misting.value) return false
    misting.value = true
    setTimeout(() => {
      void $fetch('/api/unlocks/ashiok', { method: 'POST' }).catch(() => {}).finally(() => {
        misting.value = false
        gameId.value = null
      })
    }, MIST_MS)
    return true
  }

  return { nightmareGameId, misting, rollNightmare, enterNightmare }
}
