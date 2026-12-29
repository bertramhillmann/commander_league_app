import type { NoteDecision } from '~/utils/chatNotes'

/** What an admin decides right in a chat's note (@approve), by the same requests as the pages for it. */
export function useChatDecisions() {
  const { askConfirm } = useConfirmDialog()
  const { loaded, refresh } = useLeagueState()

  const request = (decision: NoteDecision, approve: boolean) => {
    if (decision.kind === 'game') {
      return $fetch(`/api/games/pending/${decision.id}`, { method: 'PUT', body: { action: approve ? 'approve' : 'decline' } })
    }
    const player = `/api/players/${encodeURIComponent(decision.player)}`
    if (decision.kind === 'cards') {
      return $fetch(`${player}/cardpool/${approve ? 'confirm' : 'decline'}`, { method: 'POST', body: { cardNames: decision.cards } })
    }
    return $fetch(`${player}/purchases/${decision.id}/witness`, { method: 'POST', body: { action: 'confirm' } })
  }

  /** done: what to show for it, '' when the admin thought better of it or it failed (error). */
  async function decide(decision: NoteDecision, approve: boolean): Promise<{ done: string, error: string }> {
    const cards = decision.kind === 'cards'
    if (!approve && !await askConfirm({
      title: cards ? (decision.cards.length === 1 ? `Decline ${decision.cards[0]}?` : `Decline ${decision.cards.length} cards?`) : 'Decline this game?',
      message: cards
        ? 'The irregular copies leave the cardpool, and the decks they are the last copy in. The player is told about it.'
        : 'It is removed and never counts. The player is told about it.',
      confirmLabel: 'Decline',
      danger: true,
    })) return { done: '', error: '' }
    try {
      await request(decision, approve)
      // A league game more: the standings follow.
      if (decision.kind === 'game' && approve && loaded.value) void refresh()
      return { done: approve ? 'Confirmed' : 'Declined', error: '' }
    } catch (error: any) {
      return { done: '', error: error?.data?.statusMessage ?? 'That did not work. Please try again.' }
    }
  }

  return { decide }
}
