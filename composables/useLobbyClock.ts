/**
 * The current time, ticking every second while the component is mounted: for "Lobby open mm:ss".
 * `view` is the window whose timer drives it. The lobby window passes its own: the app's tab
 * is hidden behind it, and browsers slow a hidden tab's timers down to once a minute.
 */
export function useLobbyClock(view?: () => Window | null | undefined) {
  const now = ref(Date.now())
  let timer: number | undefined
  let owner: Window | undefined

  function start() {
    stop()
    owner = view?.() ?? window
    timer = owner.setInterval(() => (now.value = Date.now()), 1000)
    now.value = Date.now()
  }
  function stop() {
    if (timer !== undefined) owner?.clearInterval(timer)
    timer = undefined
  }

  onMounted(() => {
    start()
    if (view) watch(view, start)
  })
  onBeforeUnmount(stop)
  return now
}
