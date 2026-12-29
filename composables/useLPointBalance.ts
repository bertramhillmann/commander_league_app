/**
 * The signed-in player's L-Point balance (server/api/l-points), for the top menu, with the
 * number of Loosters they could open now. Shared state: the shop refreshes it after a
 * purchase, return or Looster decision.
 */
export function useLPointBalance() {
  /** Null until known (or signed out). */
  const lPointBalance = useState<number | null>('l-points:balance', () => null)
  /** Loosters the player can afford and may open now; 0 when none (or not known). */
  const openableLoosters = useState<number>('l-points:loosters', () => 0)

  async function refreshLPointBalance() {
    const response = await $fetch<{ balance: number, loosters?: number }>('/api/l-points').catch(() => null)
    if (!response) return
    lPointBalance.value = response.balance
    openableLoosters.value = response.loosters ?? 0
  }

  return { lPointBalance, openableLoosters, refreshLPointBalance }
}

/** Keeps the balance current: on sign-in, on trade and Looster missives, after a trade changed, and when changing pages. */
export function watchLPointBalance() {
  const { user } = useAuth()
  const route = useRoute()
  const { tradeRevision, loosterRevision } = useRealtimeNotifications()
  const { lastChanged: lastChangedTrade } = useTradeDialog()
  const { lPointBalance, openableLoosters, refreshLPointBalance } = useLPointBalance()

  watch([user, tradeRevision, loosterRevision, lastChangedTrade, () => route.path], ([username]) => {
    if (!username) {
      lPointBalance.value = null
      openableLoosters.value = 0
      return
    }
    void refreshLPointBalance()
  }, { immediate: true })
}
