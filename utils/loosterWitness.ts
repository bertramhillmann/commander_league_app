// A Looster can name a witness: another active player who saw it opened. Until the
// witness (or an admin) confirms it, the Looster is pending: its L-Points are spent,
// but its cards stay out of the cardpool. A witness who declines leaves it to an admin.
// See server/utils/loosterWitness.ts.

export type LoosterWitnessStatus = 'pending' | 'declined' | 'confirmed'

export interface LoosterWitness {
  /** The witness's player name. */
  player: string
  status: LoosterWitnessStatus
  requestedAt: string
  decidedAt?: string
  /** Who confirmed or declined it: the witness or an admin. */
  decidedBy?: string
}

/** Waiting for its witness or an admin: its cards are not in the cardpool yet. */
export function isLoosterPending(purchase: { witness?: { status: LoosterWitnessStatus } | null }) {
  return Boolean(purchase.witness && purchase.witness.status !== 'confirmed')
}

/** Waiting for this player (lower-cased name compared) to confirm it as its witness. */
export function awaitsWitness(purchase: { witness?: Pick<LoosterWitness, 'player' | 'status'> | null }, playerName: string) {
  return purchase.witness?.status === 'pending'
    && Boolean(playerName)
    && purchase.witness.player.toLowerCase() === playerName.toLowerCase()
}
