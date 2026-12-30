import type { CrossTradeRecord } from '~/utils/crossTrades'

export const crossTradeErrorText = (error: any) => error?.data?.statusMessage ?? 'That did not work. Please try again.'

/**
 * The cross trade popup (components/trades/CrossTradeDialog.vue, mounted once in
 * SignedInLayer): a plan from @resolve-wants not proposed yet, or a proposed cross trade.
 */
export function useCrossTrade() {
  /** What the popup shows; null when it is closed. */
  const current = useState<CrossTradeRecord | null>('cross-trade:current', () => null)
  /** Goes up when a cross trade missive arrives, so an open popup or list reloads. */
  const revision = useState('cross-trade:revision', () => 0)

  /** @resolve-wants: the best cross trade for the signed-in player, shown in the popup when there is one. */
  async function plan() {
    const result = await $fetch<{ plan: CrossTradeRecord | null, wanted: number, offered: number }>('/api/cross-trades/plan', { method: 'POST' })
    if (result.plan) current.value = result.plan
    return result
  }

  async function open(id: string) {
    const { crossTrade } = await $fetch<{ crossTrade: CrossTradeRecord }>(`/api/cross-trades/${id}`)
    current.value = crossTrade
    return crossTrade
  }

  /** Reloads the cross trade shown, if it is a proposed one. */
  async function reload() {
    if (current.value?.id) await open(current.value.id)
  }

  /** Proposes the plan shown to all its players. */
  async function propose() {
    if (!current.value || current.value.status !== 'plan') return
    const { crossTrade } = await $fetch<{ crossTrade: CrossTradeRecord }>('/api/cross-trades', {
      method: 'POST',
      body: { transfers: current.value.transfers },
    })
    current.value = crossTrade
  }

  async function confirm(confirmed = true) {
    if (!current.value?.id) return
    const { crossTrade, completed } = await $fetch<{ crossTrade: CrossTradeRecord, completed: boolean }>(
      `/api/cross-trades/${current.value.id}/confirm`,
      { method: 'POST', body: { confirmed } },
    )
    current.value = crossTrade
    return completed
  }

  async function cancel() {
    if (!current.value?.id) return
    const { crossTrade } = await $fetch<{ crossTrade: CrossTradeRecord }>(`/api/cross-trades/${current.value.id}/cancel`, { method: 'POST' })
    current.value = crossTrade
  }

  /** The signed-in player's open cross trades and those closed in the last 30 days. */
  async function list() {
    return await $fetch<CrossTradeRecord[]>('/api/cross-trades')
  }

  function close() {
    current.value = null
  }

  return { current, revision, plan, open, reload, propose, confirm, cancel, list, close }
}
