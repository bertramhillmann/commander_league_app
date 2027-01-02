import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/**
 * ALWAYS WATCHING (unlock 'sauron', utils/unlocks): a signed-in player opens the profile
 * (pages/players/[playerId]) of every other league member in one session without being AWAY in
 * between (the app in the background: another tab, minimised, phone locked; as the presence
 * counts it). The profiles seen are kept for the tab (sessionStorage: a reload keeps them,
 * closing the tab does not) and forgotten as soon as the app goes into the background. Each new
 * profile is sent to server/api/unlocks/sauron.post.ts, which compares them with the roster.
 *
 * THE EYE UPON YOU (unlock 'spotted'): every profile opened (another player's, app visible) is
 * also sent to server/api/unlocks/spotted.post.ts, which keeps them across visits and unlocks
 * once the player has opened every other active player's. Sent after ALWAYS WATCHING's answer,
 * so the server can tell when one visit brought that one already (one unlock per event).
 */

const STORE = 'unlock:sauron:visited'
let watchingAway = false

function seen(): string[] {
  try {
    const list = JSON.parse(sessionStorage.getItem(STORE) ?? '[]')
    return Array.isArray(list) ? list.filter((entry): entry is string => typeof entry === 'string') : []
  } catch {
    return []
  }
}

/** Away: the profiles seen so far no longer count. Listens once per page load, on every page. */
function forgetWhenAway() {
  if (watchingAway) return
  watchingAway = true
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') sessionStorage.removeItem(STORE)
  })
}

export function useSauron(playerName: () => string | undefined) {
  const { user } = useAuth()

  /** ALWAYS WATCHING: the profiles of this session, sent when this one is new among them. */
  function watchSession(key: string): Promise<unknown> {
    if (isUnlockFound('sauron')) return Promise.resolve() // somebody has it already
    forgetWhenAway()
    const visited = seen()
    if (visited.includes(key)) return Promise.resolve()
    visited.push(key)
    sessionStorage.setItem(STORE, JSON.stringify(visited))
    return $fetch('/api/unlocks/sauron', { method: 'POST', body: { visited } }).catch(() => {})
  }

  function visit() {
    if (!user.value || document.visibilityState !== 'visible') return
    const key = normalizeDeckIdentityKey(playerName() ?? '')
    if (!key || key === normalizeDeckIdentityKey(user.value)) return
    void watchSession(key).then(() => {
      if (isUnlockFound('spotted')) return
      return $fetch('/api/unlocks/spotted', { method: 'POST', body: { player: key } })
    }).catch(() => {})
  }

  onMounted(visit)
  watch(playerName, visit)
}
