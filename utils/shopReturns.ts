import { isLoosterPending, type LoosterWitness } from '~/utils/loosterWitness'

/**
 * Returning a shop purchase: the player asks on the purchase (shop history),
 * an admin confirms or denies it (admin page "Returns"). A confirmed return
 * removes the purchase, which gives its L-Points back (the balance is earnings
 * minus the cost of every purchase), and takes what it brought out again: the
 * bought card from the cardpool, the slot from every deck.
 */

/** A purchase's return as the purchase carries it. Confirmed returns remove the purchase. */
export type PurchaseReturnStatus = 'pending' | 'denied'

export interface PurchaseReturnRequest {
  status: PurchaseReturnStatus
  requestedAt: string
  decidedAt?: string
  decidedBy?: string
  /** Why an admin denied it, if they said. */
  note?: string
}

/** A return as the admin page lists it. `processing`: an admin is confirming it right now. */
export type ShopReturnStatus = 'pending' | 'processing' | 'confirmed' | 'denied'

export interface ShopReturnPurchase {
  name: string
  type: string
  cost: number
  set: string
  setName: string
  /** YYYY-MM-DD */
  date: string
  priceEuro: number
}

export interface ShopReturnEntry {
  id: string
  player: string
  purchaseId: string
  purchase: ShopReturnPurchase
  status: ShopReturnStatus
  requestedAt: string
  decidedAt?: string
  decidedBy?: string
  note?: string
  /** Decks a returned card left (its last copy went). */
  decks?: string[]
  /** Pending returns: why it cannot be confirmed as things stand now. */
  blocker?: string
}

export type PurchaseReturnKind = 'looster' | 'card' | 'slot' | 'other'

export function purchaseReturnKind(type: string): PurchaseReturnKind {
  if (type === 'looster') return 'looster'
  if (type.startsWith('card:')) return 'card'
  if (type === 'commander_slot_2' || type === 'commander_slot_3') return 'slot'
  return 'other'
}

export const MAX_RETURN_NOTE_LENGTH = 300

/**
 * Why a player cannot ask to return this purchase, from what the purchase
 * shows ('' when they can). The server also checks the cardpool: a bought card
 * that is no longer in it (traded away) cannot go back.
 */
export function purchaseReturnBlock(purchase: { type: string, cards?: string[], returnRequest?: PurchaseReturnRequest | null, witness?: LoosterWitness | null }) {
  if (isLoosterPending(purchase)) return 'This Looster waits for its witness or an admin to confirm it.'
  if (purchase.returnRequest?.status === 'pending') return 'A return is requested already.'
  if (purchase.returnRequest?.status === 'denied') return 'An admin denied the return of this purchase.'
  if (purchaseReturnKind(purchase.type) === 'looster' && (purchase.cards?.length ?? 0) > 0) {
    return 'Cards from this Looster are in your cardpool already: it cannot be returned any more.'
  }
  return ''
}

/** What confirming a return does, in a sentence. Without `player`, said to the player themselves. */
export function describeReturnEffect(purchase: { name: string, type: string, cost: number }, player?: string) {
  const whom = player ?? 'you'
  const whose = player ? `${player}'s` : 'your'
  const points = `${formatReturnPoints(purchase.cost)} L-Points go back to ${whom}`
  switch (purchaseReturnKind(purchase.type)) {
    case 'card':
      return `${points}, and ${purchase.name} leaves ${whose} cardpool (and ${whose} decks, if it is the last copy).`
    case 'slot':
      return `${points}, and every deck of ${player ?? 'yours'} loses this game changer / combo slot. Decks that use more slots than are left get flagged.`
    case 'looster':
      return `${points}, and the Looster leaves the shop history.`
    default:
      return `${points}, and the purchase leaves the shop history.`
  }
}

function formatReturnPoints(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '')
}
