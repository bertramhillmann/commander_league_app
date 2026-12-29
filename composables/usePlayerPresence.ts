import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/**
 * - online: the app is open and visible.
 * - playing: at the table of a running game.
 * - away: connected, but the app is in the background (another tab, minimised, phone locked).
 * - offline: not connected.
 */
export type PlayerPresence = 'online' | 'playing' | 'away' | 'offline'

export const PRESENCE_LABELS: Record<PlayerPresence, string> = {
  online: 'Online', playing: 'In a game', away: 'Away', offline: 'Offline',
}

/** Who is there, the same in every view. Joins the two connections: Play knows who looks at the app, realtime who has it open. */
export function usePlayerPresence() {
  const { active, playing, connected } = useReadyPod()
  const { onlinePlayers } = useRealtimeNotifications()
  const { user } = useAuth()

  const states = computed(() => {
    const map = new Map<string, PlayerPresence>()
    // Without the Play connection nobody can be told apart as away.
    for (const key of onlinePlayers.value) map.set(key, connected.value ? 'away' : 'online')
    for (const key of playing.value) map.set(key, 'playing')
    for (const { key } of active.value) map.set(key, 'online')
    return map
  })

  function presenceOf(name: string): PlayerPresence {
    return states.value.get(normalizeDeckIdentityKey(name)) ?? 'offline'
  }

  /** Can be asked into a pod (the server checks the same): players who are away are told on their phone. */
  function isReachable(name: string) {
    return ['online', 'away'].includes(presenceOf(name))
  }

  /** No other player is online (away does not count). False until the lists arrived: you are on them, and looking at the app. */
  function isAlone() {
    const own = normalizeDeckIdentityKey(user.value ?? '')
    return ['online', 'playing'].includes(presenceOf(own)) && ![...states.value].some(([key, presence]) => key !== own && presence !== 'away')
  }

  return { presenceOf, isReachable, isAlone }
}
