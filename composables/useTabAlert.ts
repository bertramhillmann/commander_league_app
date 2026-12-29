/**
 * What happened while the player was in another tab or window, shown as this tab's title:
 * "New trade request", or "(3) Message from Anna" for three things, the newest from Anna. Coming back clears it.
 */

// Filled in the browser only. News by its id, so nothing counts twice (e.g. an invitation after a reconnect).
const news = shallowRef<ReadonlyMap<string, string>>(new Map())

const isAway = () => document.hidden || !document.hasFocus()

/** Puts this into the tab's title, unless the player is looking at the page. */
export function alertTab(id: string, text: string) {
  if (!isAway()) return
  const next = new Map(news.value)
  // Last again if it was there already: the title names the newest.
  next.delete(id)
  news.value = next.set(id, text)
}

function clearWhenBack() {
  if (news.value.size && !isAway()) news.value = new Map()
}

/** Called once, by app.vue. */
export function useTabAlertTitle() {
  // Around the title of whichever page is open, which comes back afterwards.
  useHead(() => {
    const count = news.value.size
    const latest = [...news.value.values()].at(-1)
    const alert = latest && (count > 1 ? `(${count}) ${latest}` : latest)
    return { titleTemplate: (title?: string) => alert || title || null }
  })

  onMounted(() => {
    window.addEventListener('focus', clearWhenBack)
    document.addEventListener('visibilitychange', clearWhenBack)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('focus', clearWhenBack)
    document.removeEventListener('visibilitychange', clearWhenBack)
  })
}
