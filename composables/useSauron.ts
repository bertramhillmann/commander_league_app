import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/**
 * ALWAYS WATCHING (unlock 'sauron', utils/unlocks): a signed-in player opens the profile
 * (pages/players/[playerId]) of every other league member in one session without being AWAY in
 * between (the app in the background: another tab, minimised, phone locked; as the presence
 * counts it). The profiles seen are kept for the tab (sessionStorage: a reload keeps them,
 * closing the tab does not) and forgotten as soon as the app goes into the background. Each new
 * profile is sent to server/api/unlocks/sauron.post.ts, which compares them with the roster.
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

  function visit() {
    if (isUnlockFound('sauron')) return // somebody has it already
    if (!user.value || document.visibilityState !== 'visible') return
    forgetWhenAway()
    const key = normalizeDeckIdentityKey(playerName() ?? '')
    if (!key || key === normalizeDeckIdentityKey(user.value)) return
    const visited = seen()
    if (visited.includes(key)) return
    visited.push(key)
    sessionStorage.setItem(STORE, JSON.stringify(visited))
    void $fetch('/api/unlocks/sauron', { method: 'POST', body: { visited } }).catch(() => {})
  }

  onMounted(visit)
  watch(playerName, visit)
}
