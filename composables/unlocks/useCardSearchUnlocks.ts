import type { Ref } from 'vue'

/**
 * LAVA AXE and THE IDIOT SANDWICH (server/utils/cardSearch): a cardpool's text search, once it has
 * rested for `SEARCH_MS` (so "bread" on the way to "breadcrumbs" doesn't count), is sent when it
 * holds one of their words; `where`: the player's own cardpool (LAVA AXE counts only there), another
 * one, or null while the field searches something else (the wantlist). Signed in;
 * each unlock asked once per page, never once somebody has it.
 */
const SEARCH_MS = 800
const LAVA = /\blava\s+axe\b/i
const BREAD = /\b(toast|bread)\b/i

export function useCardSearchUnlocks(query: Ref<string>, where: () => 'own' | 'other' | null) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const asked = new Set<string>()

  function check(text: string) {
    const place = where()
    if (!useAuth().user.value || !place) return
    const lava = place === 'own' && LAVA.test(text) && !asked.has('lava') && !isUnlockFound('lava')
    const bread = BREAD.test(text) && !asked.has('idiot') && !isUnlockFound('idiot')
    if (!lava && !bread) return
    const ids = [...(lava ? ['lava'] : []), ...(bread ? ['idiot'] : [])]
    for (const id of ids) asked.add(id)
    void $fetch('/api/unlocks/cardsearch', { method: 'POST', body: { query: text, own: place === 'own' } })
      .catch(() => { for (const id of ids) asked.delete(id) })
  }

  watch(query, (text) => {
    clearTimeout(timer)
    timer = setTimeout(() => check(text), SEARCH_MS)
  })
  onBeforeUnmount(() => clearTimeout(timer))
}
