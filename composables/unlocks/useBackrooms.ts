import { ref } from 'vue'
import { isUnlockFound } from '~/composables/unlocks/useUnlocks'
import { MISSIVE_PAGES } from '~/utils/missives'

/**
 * THE BACKROOMS (unlock 'backrooms'): five page changes through the app's own links within a
 * second noclip the player out of reality, to /level-0 (pages/level-0): yellow, nothing to do.
 * While trapped, the router lets them go nowhere (back included) but to the page the unlock's
 * missive opens; the missive is the only way out. The server grants it
 * (server/api/unlocks/backrooms.post.ts). Should it not (somebody was faster), they are let out.
 */
export const LEVEL_ZERO = '/level-0'
const NOCLIP_CHANGES = 5
const NOCLIP_MS = 1000
const LET_OUT_MS = 5000
const EXIT = MISSIVE_PAGES['unlock.gained']?.path ?? '/account'

/** Trapped in level 0 right now (module-level: one per tab, gone on reload). */
export const trapped = ref(false)
let installed = false

export function useBackrooms() {
  if (import.meta.server || installed) return
  installed = true
  const router = useRouter()
  const { user } = useAuth()
  let changes: number[] = []

  router.beforeEach((to, from) => {
    if (!trapped.value || from.path !== LEVEL_ZERO || to.path === LEVEL_ZERO) return
    // The missive's page is the way out; nothing else leaves level 0.
    if (to.path === EXIT) {
      trapped.value = false
      return
    }
    return false
  })

  router.afterEach((to, from, failure) => {
    if (failure || to.fullPath === from.fullPath || trapped.value) return
    const now = Date.now()
    changes = [...changes.filter(at => now - at < NOCLIP_MS), now]
    if (changes.length < NOCLIP_CHANGES || !user.value || isUnlockFound('backrooms') || to.path === LEVEL_ZERO) return
    changes = []
    void noclip(router)
  })
}

async function noclip(router: ReturnType<typeof useRouter>) {
  trapped.value = true
  await router.replace(LEVEL_ZERO)
  // Sent elsewhere (a page closed while the league starts): no backrooms this time.
  if (router.currentRoute.value.path !== LEVEL_ZERO) {
    trapped.value = false
    return
  }
  let unlocked = false
  try {
    unlocked = (await $fetch<{ unlocked: boolean }>('/api/unlocks/backrooms', { method: 'POST' })).unlocked
  } catch {
    // No way out from the server: let them go below.
  }
  if (!unlocked) {
    setTimeout(() => {
      trapped.value = false
      void router.replace('/dashboard')
    }, LET_OUT_MS)
  }
}
