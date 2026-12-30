import type { PendingGameEntry } from '~/utils/gameTypes'

/** What the game list and the admin popup share about paper games waiting for approval. */
export function usePendingGameReview() {
  const { displayName } = usePlayerNames()
  const { askConfirm } = useConfirmDialog()

  const byPlace = (game: PendingGameEntry) => [...game.players].sort((left, right) => left.placement - right.placement)

  /** "eliminated by Franz · commander cast 3×" */
  function detailsOf(player: PendingGameEntry['players'][number]) {
    return [
      player.eliminatedBy ? `eliminated by ${displayName(player.eliminatedBy)}` : '',
      player.commanderCasts !== null ? `commander cast ${player.commanderCasts}×` : '',
    ].filter(Boolean).join(' · ')
  }

  const decideGame = (id: string, action: 'approve' | 'decline') =>
    $fetch(`/api/games/pending/${encodeURIComponent(id)}`, { method: 'PUT', body: { action } })

  /** Asks before the game `submittedBy` entered is declined. */
  const confirmDecline = (submittedBy: string) => askConfirm({
    title: 'Decline this game?',
    message: `The game ${displayName(submittedBy)} entered is removed and never counts. They are told about it.`,
    confirmLabel: 'Decline',
    danger: true,
  })

  return { byPlace, detailsOf, decideGame, confirmDecline }
}
