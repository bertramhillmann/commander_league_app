import type { UnlockId, UnlockStatus } from '~/utils/unlocks'

/**
 * The signed-in player's unlocks (utils/unlocks). Browser only: loaded when the realtime
 * connection is ready and again on `unlocks.changed` (composables/useRealtimeNotifications).
 * Kept outside useState so the chat (composables/useChat) can read it from timers.
 */
const status = shallowRef<UnlockStatus>({ owned: [], found: [], icon: '', tom: null })
let loading: Promise<void> | null = null

/** Loads them again. Without a connection the last known ones stay. */
export function refreshUnlocks() {
  if (import.meta.server) return Promise.resolve()
  loading ??= $fetch<UnlockStatus>('/api/unlocks')
    .then((value) => { status.value = value })
    .catch(() => {})
    .finally(() => { loading = null })
  return loading
}

/** Signed out: nothing is theirs. */
export function clearUnlocks() {
  status.value = { owned: [], found: [], icon: '', tom: null }
}

/**
 * Somebody found `unlock` (realtime `unlock.found`, sent to every connected player the moment it is
 * granted). Its mechanic stops asking the server for it; the server decides either way.
 */
export function noteUnlockFound(unlock: UnlockId) {
  if (status.value.found.includes(unlock)) return
  status.value = { ...status.value, found: [...status.value.found, unlock] }
}

/** Whether anybody owns `unlock` already, as far as this page knows. Readable from timers and handlers. */
export const isUnlockFound = (unlock: UnlockId) => status.value.found.includes(unlock)

/** Whether Tom (utils/tom) is in this player's chat: waiting for them tonight, or their friend. */
export const tomState = () => status.value.tom

/** Accepts Tom's friend request. 'gone': he has moved on (a new day). 'error': no answer, try again. */
export async function befriendTom(): Promise<'friend' | 'gone' | 'error'> {
  try {
    await $fetch('/api/unlocks/tom', { method: 'POST' })
    status.value = { ...status.value, tom: 'friend', owned: [...new Set([...status.value.owned, 'tom' as const])] }
    return 'friend'
  } catch (error: any) {
    if (error?.statusCode !== 410 && error?.response?.status !== 410) return 'error'
    void refreshUnlocks()
    return 'gone'
  }
}

export function useUnlocks() {
  const owned = computed(() => status.value.owned)
  const found = computed(() => status.value.found)
  const icon = computed(() => status.value.icon)
  const tom = computed(() => status.value.tom)

  /** Shows `next` instead of their portrait ('' for the portrait). Throws the server's refusal. */
  async function chooseIcon(next: UnlockId | '') {
    const result = await $fetch<{ ok: boolean, icon: UnlockId | '' }>('/api/account/player-icon', { method: 'PUT', body: { icon: next } })
    status.value = { ...status.value, icon: result.icon }
    return result.icon
  }

  return { owned, found, icon, tom, refresh: refreshUnlocks, chooseIcon }
}
