import { toRaw } from 'vue'
import type { LeagueProjection } from '~/utils/league/projection'
import { runLeagueProjection } from '~/utils/league/runner'
import { compareGamesChronological, useLeagueState } from '~/composables/useLeagueState'

// The league state is replaced as a whole on every recompute, so its identity says
// which projection belongs to it. One projection covers every player.
const projections = new WeakMap<object, Promise<LeagueProjection | null>>()

/** The league played out to its end (browser only, computed in the background). */
export function useLeagueProjection() {
  const { games, players, gameRecords, loaded } = useLeagueState()
  const { rawSettings } = useLeagueSettings()
  const projection = shallowRef<LeagueProjection | null>(null)
  const pending = ref(true)

  if (import.meta.client) {
    watch([gameRecords, loaded], async () => {
      if (!loaded.value) return
      const key = toRaw(gameRecords.value)
      let request = projections.get(key)
      if (!request) {
        request = runLeagueProjection({
          games: [...games.value].sort(compareGamesChronological),
          gameRecords: key,
          players: toRaw(players.value),
          settings: toRaw(rawSettings.value),
        }).catch((error) => {
          console.warn('[league] Projection failed.', error)
          return null
        })
        projections.set(key, request)
      }

      pending.value = true
      const result = await request
      // A newer league state may have replaced this one in the meantime.
      if (toRaw(gameRecords.value) !== key) return
      projection.value = result
      pending.value = false
    }, { immediate: true })
  }

  return { projection, pending }
}
