import { isSubPage } from '~/utils/subPages'

/**
 * SUB PAGE RAIDER (unlock 'laura', utils/unlocks): every page of utils/subPages a signed-in
 * player opens is told to server/api/unlocks/laura.post.ts, which keeps them for the player
 * across visits and hands out the unlock once all are there. Each page once per page load.
 * Started in app.vue.
 */
export function useSubPageRaider() {
  if (import.meta.server) return
  const route = useRoute()
  const { user } = useAuth()
  const sent = new Set<string>()

  watch(() => [route.name, user.value] as const, ([name]) => {
    if (!user.value || isUnlockFound('laura') || !isSubPage(name) || sent.has(name)) return
    sent.add(name)
    void $fetch('/api/unlocks/laura', { method: 'POST', body: { page: name } }).catch(() => sent.delete(name))
  }, { immediate: true })
}
