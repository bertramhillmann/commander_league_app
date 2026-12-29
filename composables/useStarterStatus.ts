import type { StarterStatus } from '~/utils/starterSets'

/** The page where a player chooses their starting display and opens its boosters. */
export const STARTING_DISPLAY_PATH = '/starting-display'

/** Pages a player may see while the league is being started and their starting display is not complete. */
const OPEN_WHILE_STARTING = new Set([STARTING_DISPLAY_PATH, '/account', '/rules', '/rules/sets', '/rules/banlist'])

/**
 * The signed-in player's starting display (server/api/starter/status). While an
 * admin has "Start the league" on and the player's starting display is not
 * complete, they see nothing but their account, the rules and the starting display page.
 */
export function useStarterStatus() {
  const status = useState<StarterStatus | null>('starter:status', () => null)
  const loadedFor = useState<string | null>('starter:loadedFor', () => null)

  async function refresh() {
    const requestFetch = import.meta.server ? useRequestFetch() : $fetch
    try {
      status.value = await requestFetch<StarterStatus>('/api/starter/status')
    } catch {
      status.value = null
    }
    return status.value
  }

  /** Loads once per signed-in player; refresh() after changes. */
  async function ensure(user: string) {
    if (loadedFor.value === user && status.value) return status.value
    loadedFor.value = user
    return await refresh()
  }

  /** "Start the league" is on, starter sets exist, and this player's display is not complete. */
  const locked = computed(() => isStarterLocked(status.value))

  return { status, locked, refresh, ensure }
}

export function isStarterLocked(status: StarterStatus | null) {
  return Boolean(status?.leagueStart && status.required && !status.finalized)
}

export function isOpenWhileStarting(path: string) {
  return OPEN_WHILE_STARTING.has(path.replace(/\/+$/, '') || '/')
}
