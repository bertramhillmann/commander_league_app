import { cardNameKey } from '~/utils/cardpool'

/**
 * Proof requests for foil copies are missives (type foil.proof-requested). Their id names
 * the card, and the time, so the same card can be asked about again later.
 */
export const foilProofNoticeId = (cardName: string, at: Date) => `foil-proof:${at.getTime()}:${cardNameKey(cardName)}`

/** The card key a proof request's id names, or '' for another id. */
export function foilProofCardKey(sourceEventId: string) {
  const match = /^foil-proof:\d+:(.+)$/s.exec(sourceEventId)
  return match?.[1] ?? ''
}
