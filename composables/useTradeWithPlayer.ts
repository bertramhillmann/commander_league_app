import type { CardMenuItem, TradeRecord } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/**
 * A trade with one other player from a right-click menu: the open one you already share
 * (two players have one at a time), or else a new one with nothing in it yet, e.g. to give
 * them L-Points alone. Used by the player page and the players widget.
 */
export function useTradeWithPlayer() {
  const { openTrade } = useTradeDialog()
  const { openTrades, refreshOpenCount } = useOpenTrades()
  const { displayName } = usePlayerNames()
  const opening = useState('trades:opening-empty', () => false)

  /** The open trade you already share with this player, if any. */
  function openTradeWith(player: string) {
    const key = normalizeDeckIdentityKey(player)
    return openTrades.value.find((trade) => trade.status === 'open'
      && [trade.requester, trade.owner].some((name) => normalizeDeckIdentityKey(name) === key)) ?? null
  }

  function tradeMenuItem(player: string): CardMenuItem {
    const shown = displayName(player)
    return openTradeWith(player)
      ? { key: 'trade', label: 'Open your trade', icon: '⇄', hint: `You already have an open trade with ${shown}` }
      : { key: 'trade', label: 'Open empty trade', icon: '⇄', hint: `${shown} hears of it once you add something`, disabled: opening.value }
  }

  /** Opens the trade in the dialog. Returns what to tell the player if it could not be opened. */
  async function openTradeWithPlayer(player: string): Promise<string | null> {
    const existing = openTradeWith(player)
    if (existing) {
      openTrade(existing.id)
      return null
    }
    if (opening.value) return null
    opening.value = true
    try {
      const response = await $fetch<{ trade: TradeRecord }>('/api/trades/empty', { method: 'POST', body: { with: player } })
      openTrade(response.trade.id)
      void refreshOpenCount()
      return null
    } catch (error: any) {
      return error?.data?.statusMessage ?? 'The trade could not be opened. Please try again.'
    } finally {
      opening.value = false
    }
  }

  return { openTradeWith, tradeMenuItem, openTradeWithPlayer }
}
