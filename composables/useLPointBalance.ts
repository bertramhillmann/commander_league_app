/**
 * The signed-in player's L-Point balance (server/api/l-points), for the top menu.
 * Shared state: the shop refreshes it after a purchase, return or Looster decision.
 */
export function useLPointBalance() {
  /** Null until known (or signed out). */
  const lPointBalance = useState<number | null>('l-points:balance', () => null)

  async function refreshLPointBalance() {
    const response = await $fetch<{ balance: number }>('/api/l-points').catch(() => null)
    if (response) lPointBalance.value = response.balance
  }

  return { lPointBalance, refreshLPointBalance }
}

/** Keeps the balance current: on sign-in, on trade and Looster missives, after a trade changed, and when changing pages. */
export function watchLPointBalance() {
  const { user } = useAuth()
  const route = useRoute()
  const { tradeRevision, loosterRevision } = useRealtimeNotifications()
  const { lastChanged: lastChangedTrade } = useTradeDialog()
  const { lPointBalance, refreshLPointBalance } = useLPointBalance()

  watch([user, tradeRevision, loosterRevision, lastChangedTrade, () => route.path], ([username]) => {
    if (!username) {
      lPointBalance.value = null
      return
    }
    void refreshLPointBalance()
  }, { immediate: true })
}
