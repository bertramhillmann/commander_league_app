import type { DeckImpactCard, TradeRecord } from '~/utils/cardpool'
import type { ChatMessage } from '~/utils/chat'
import type { QuickTradeStatus } from '~/utils/quickTrade'

const errorText = (error: any) => error?.data?.statusMessage ?? 'That did not work. Please try again.'

/** Quick trades in the chat: offering one, and answering it (server/api/trades/quick). */
export function useQuickTrade() {
  const { askConfirm } = useConfirmDialog()
  const { lastChanged } = useTradeDialog()
  const { refreshOpenCount } = useOpenTrades()
  const { user } = useAuth()

  /** Sends the request; when cards would leave the player's decks, asks and sends it again. Null when they keep them. */
  async function withDeckQuestion<T>(request: (acceptDeckRemoval: boolean) => Promise<T>, message: string, confirmLabel: string) {
    try {
      return await request(false)
    } catch (error: any) {
      const impact: DeckImpactCard[] | undefined = error?.data?.data?.deckImpact
      if (!impact?.length) throw error
      const agreed = await askConfirm({
        eyebrow: 'Before you confirm',
        title: 'Cards will leave your decks',
        message: `${message} The decks will be faulty until you replace them.`,
        notice: impact.map((card) => `${card.name} (${(card.deckInfo?.map((deck) => deck.label) ?? card.decks).join(', ')})`).join(' · '),
        confirmLabel,
        cancelLabel: 'Keep my cards',
      })
      return agreed ? await request(true) : null
    }
  }

  /** Offers the trade written in `text`. sent: false without an error when the player thought better of it. */
  async function offerQuickTrade(to: string, text: string): Promise<{ sent: boolean, error: string }> {
    try {
      const response = await withDeckQuestion(
        (acceptDeckRemoval) => $fetch<{ message: ChatMessage }>('/api/trades/quick', { method: 'POST', body: { to, text, acceptDeckRemoval } }),
        'Once the other player confirms, these cards leave your decks.',
        'Offer trade',
      )
      // It comes over the realtime connection too, unless that is down right now.
      if (response) receiveChatMessage(response.message)
      return { sent: Boolean(response), error: '' }
    } catch (error) {
      return { sent: false, error: errorText(error) }
    }
  }

  /** Shows what became of these offers, in case nobody told this browser. */
  async function refreshQuickTrades(messages: ChatMessage[]) {
    const open = messages.filter((message) => message.trade?.status === 'open').slice(-50)
    if (!open.length) return
    const response = await $fetch<{ trades: Array<{ id: string, status: QuickTradeStatus, tradeId?: string }> }>(
      '/api/trades/quick', { query: { ids: open.map((message) => message.id).join(',') } },
    ).catch(() => null)
    for (const trade of response?.trades ?? []) {
      const message = open.find((entry) => entry.id === trade.id)
      if (message && trade.status !== 'open') receiveQuickTradeAnswer({ ...trade, from: message.from, to: message.to })
    }
  }

  /** Answers the offer in this message. Returns the error, or ''. */
  async function answerQuickTrade(message: ChatMessage, action: 'accept' | 'decline' | 'withdraw') {
    const player = user.value
    try {
      const response = await withDeckQuestion(
        (acceptDeckRemoval) => $fetch<{ status: QuickTradeStatus, tradeId?: string, trade?: TradeRecord }>(
          `/api/trades/quick/${encodeURIComponent(message.id)}`, { method: 'POST', body: { action, acceptDeckRemoval } },
        ),
        'This completes the trade: these cards leave your decks.',
        'Confirm trade',
      )
      if (!response || user.value !== player) return ''
      receiveQuickTradeAnswer({ id: message.id, from: message.from, to: message.to, status: response.status, tradeId: response.tradeId })
      if (response.trade) {
        // The trades page and the L-Points in the menu follow this.
        lastChanged.value = response.trade
        void refreshOpenCount()
      }
      return ''
    } catch (error) {
      void refreshQuickTrades([message])
      return errorText(error)
    }
  }

  return { offerQuickTrade, answerQuickTrade, refreshQuickTrades }
}
