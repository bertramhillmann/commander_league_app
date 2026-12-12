import type { TradeRecord } from '~/utils/cardpool'

/**
 * The open trades the signed-in player is part of (asking or asked).
 * Shared state: the top menu shows the count and the list, the trades page refreshes it.
 */
export function useOpenTrades() {
  const openTrades = useState<TradeRecord[]>('trades:open-list', () => [])
  const openCount = computed(() => openTrades.value.length)

  async function refreshOpenCount() {
    const response = await $fetch<{ trades: TradeRecord[] }>('/api/trades', { query: { status: 'open' } })
      .catch(() => null)
    if (response) openTrades.value = response.trades
  }

  return { openTrades, openCount, refreshOpenCount }
}

/** Keeps the list current: on sign-in, on trade notifications, and when changing pages. */
export function watchOpenTrades() {
  const { user } = useAuth()
  const route = useRoute()
  const { tradeRevision } = useRealtimeNotifications()
  const { openTrades, refreshOpenCount } = useOpenTrades()

  watch([user, tradeRevision, () => route.path], ([username]) => {
    if (!username) {
      openTrades.value = []
      return
    }
    void refreshOpenCount()
  }, { immediate: true })
}
