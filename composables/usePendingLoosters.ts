import type { LoosterPurchaseRecord } from '~/utils/loosterPurchases'
import { awaitsWitness } from '~/utils/loosterWitness'
import { formatPlayerName } from '~/utils/playerNames'

/**
 * Loosters waiting to be confirmed that the signed-in player can act on: those they are
 * the witness of, and for admins every other pending one (see server/utils/loosterWitness).
 * Shared state: the top menu marks "Shop" while the player has some to confirm as witness,
 * the shop lists them all.
 */
export function usePendingLoosters() {
  const { user } = useAuth()
  const pendingLoosters = useState<LoosterPurchaseRecord[]>('loosters:pending', () => [])
  /** Loosters this player still has to confirm as their witness. */
  const witnessCount = computed(() => {
    const me = user.value ? formatPlayerName(user.value) : ''
    return pendingLoosters.value.filter((purchase) => awaitsWitness(purchase, me)).length
  })

  async function refreshPendingLoosters() {
    const response = await $fetch<{ purchases: LoosterPurchaseRecord[] }>('/api/purchases/pending').catch(() => null)
    if (response) pendingLoosters.value = response.purchases
  }

  return { pendingLoosters, witnessCount, refreshPendingLoosters }
}

/** Keeps the list current: on sign-in, on witness missives, and when changing pages. */
export function watchPendingLoosters() {
  const { user } = useAuth()
  const route = useRoute()
  const { loosterRevision } = useRealtimeNotifications()
  const { pendingLoosters, refreshPendingLoosters } = usePendingLoosters()

  watch([user, loosterRevision, () => route.path], ([username]) => {
    if (!username) {
      pendingLoosters.value = []
      return
    }
    void refreshPendingLoosters()
  }, { immediate: true })
}
