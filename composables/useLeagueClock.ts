/**
 * The current time for everything that shows how far the league is. The server's
 * time comes with the page, so both render the same; then it moves on every minute.
 */
export function useLeagueClock() {
  const now = useState('league:clock', () => Date.now())
  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    now.value = Date.now()
    timer = setInterval(() => (now.value = Date.now()), 60_000)
  })
  onBeforeUnmount(() => clearInterval(timer))
  return now
}
