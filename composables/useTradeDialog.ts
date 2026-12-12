import type { TradeRecord } from '~/utils/cardpool'

/**
 * The trade dialog (components/trades/TradeDialog.vue, mounted once in app.vue)
 * shows whichever trade is open here, from any page.
 */
export function useTradeDialog() {
  const openTradeId = useState<string | null>('trade-dialog:id', () => null)
  /** The trade the player went off to pick cards for; the cardpool shows a way back. */
  const pickingFor = useState<{ tradeId: string, player: string } | null>('trade-dialog:picking', () => null)
  /** Last version of a trade the dialog changed, so lists can update without a refetch. */
  const lastChanged = useState<TradeRecord | null>('trade-dialog:changed', () => null)

  function openTrade(id: string) {
    openTradeId.value = id
  }

  function closeTrade() {
    openTradeId.value = null
  }

  return { openTradeId, pickingFor, lastChanged, openTrade, closeTrade }
}
