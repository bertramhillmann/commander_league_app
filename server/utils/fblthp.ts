import { grantUnlock } from './unlocks'

/**
 * ARE YOU LOST TOO? ('fblthp'): each time a card at a table is flipped face down (F, "Flip down":
 * the `flip` action in server/utils/playTable), Fblthp hides on its back, 1 time in 200
 * (TableCard.fblthp, seen by everyone at the table). Flipped up again or moved elsewhere, he is
 * gone. The first one to click him (server/api/play-socket, message `fblthp`; spectators too)
 * gets the unlock, and he is gone then as well.
 */

export const FBLTHP_CHANCE = 0.005

/** A card was just flipped: face down, maybe he is there now; face up, he is gone. */
export function hideFblthp(card: { faceDown: boolean, fblthp?: boolean }, random = Math.random()) {
  if (card.faceDown && random < FBLTHP_CHANCE) card.fblthp = true
  else delete card.fblthp
}

let settled = false

/** Someone clicked him: he leaves the card, and the first one gets the unlock. False if he was not there. */
export function catchFblthp(card: { faceDown: boolean, fblthp?: boolean } | undefined, player: { name: string, nameKey: string }) {
  if (!card?.fblthp) return false
  delete card.fblthp
  if (!settled) {
    settled = true
    grantUnlock('fblthp', player).catch((error) => {
      settled = false
      console.error('[unlocks] Could not hand out fblthp', error)
    })
  }
  return true
}
