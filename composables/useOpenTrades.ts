import type { TradeRecord } from '~/utils/cardpool'

/**
 * The open trades the signed-in player is part of (asking or asked), and the completed
 * ones whose cards they still have to hand over (not exchanged).
 * Shared state: the top menu shows the counts and the list, the trades page refreshes them.
 */
export function useOpenTrades() {
  const openTrades = useState<TradeRecord[]>('trades:open-list', () => [])
  const openCount = computed(() => openTrades.value.length)
  const unexchangedCount = useState('trades:unexchanged-count', () => 0)

  async function refreshOpenCount() {
    const [open, unexchanged] = await Promise.all(['open', 'unexchanged'].map((status) =>
      $fetch<{ trades: TradeRecord[] }>('/api/trades', { query: { status } }).catch(() => null)))
    if (open) openTrades.value = open.trades
    if (unexchanged) unexchangedCount.value = unexchanged.trades.length
  }

  return { openTrades, openCount, unexchangedCount, refreshOpenCount }
}

/** Keeps the list current: on sign-in, on trade notifications, and when changing pages. */
export function watchOpenTrades() {
  const { user } = useAuth()
  const route = useRoute()
  const { tradeRevision } = useRealtimeNotifications()
  const { openTrades, unexchangedCount, refreshOpenCount } = useOpenTrades()

  watch([user, tradeRevision, () => route.path], ([username]) => {
    if (!username) {
      openTrades.value = []
      unexchangedCount.value = 0
      return
    }
    void refreshOpenCount()
  }, { immediate: true })
}
