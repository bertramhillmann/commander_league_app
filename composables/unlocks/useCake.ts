/**
 * THERE IS NO CAKE (unlock 'glados', utils/unlocks): on 1 page load in 200 a cake button stands
 * between the top menu's entries (components/UI/TopMenu: the desktop row and the phone drawer).
 * The first player to click it gets the unlock (server/api/unlocks/glados.post.ts); once it is
 * owned, the cake never shows again (asked of server/api/unlocks/glados.get.ts, only on a hit).
 *
 * Rolled once per page load, not per navigation inside the app, and only for signed-in players.
 * The same spot, as a share of the list, is used in both menus.
 */

export const CAKE_CHANCE = 0.005
/** A 24×24 line icon: a cake with a candle. */
export const CAKE_ICON = 'M4 21h16M5 21v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M5 16.5c1.2 1 2.3 1 3.5 0s2.3-1 3.5 0s2.3 1 3.5 0s2.3-1 3.5 0M12 12V8.5M12 3.5c.9 1 1.2 1.8.6 2.6a.75.75 0 0 1-1.2 0c-.6-.8-.3-1.6.6-2.6z'

// One roll per page load: the top menu is mounted again on some pages.
let rolled = false

/** Where the cake stands in a list of `count` entries: before the entry at this index (never first or last). */
export function cakeSlot(share: number, count: number) {
  if (count < 2) return -1
  return 1 + Math.min(count - 2, Math.floor(share * (count - 1)))
}

export function useCake() {
  const { user } = useAuth()
  // Shared by both menus; null while there is no cake.
  const share = useState<number | null>('cake:share', () => null)

  onMounted(async () => {
    if (rolled) return
    rolled = true
    if (!user.value || Math.random() >= CAKE_CHANCE || isUnlockFound('glados')) return
    const spot = Math.random()
    const status = await $fetch<{ free: boolean }>('/api/unlocks/glados').catch(() => null)
    if (status?.free) share.value = spot
  })

  /** Index in a list of `count` entries before which the cake stands, or -1. */
  // Gone as soon as anybody has it (realtime unlock.found), also while it is on screen.
  const slotIn = (count: number) => (share.value === null || !user.value || isUnlockFound('glados') ? -1 : cakeSlot(share.value, count))

  function eat() {
    share.value = null
    if (isUnlockFound('glados')) return
    void $fetch('/api/unlocks/glados', { method: 'POST' }).catch(() => {})
  }

  return { slotIn, eat }
}
