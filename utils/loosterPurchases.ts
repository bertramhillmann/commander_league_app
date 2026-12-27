import type { PurchaseReturnRequest } from '~/utils/shopReturns'
import type { LoosterWitness } from '~/utils/loosterWitness'
import { leagueDayOf } from '~/utils/timeZone'

export interface LoosterPurchaseDocument {
  name?: string
  type?: string
  cost?: number
  set?: string
  set_name?: string
  cards?: string[]
  cardPrintings?: LoosterCardPrinting[]
  date?: string
  priceEuro?: number
  createdAt?: string
  updatedAt?: string
}

export interface LoosterCardPrinting {
  name: string
  scryfallUrl: string
  setCode: string
}

export interface LoosterPurchaseRecord extends Required<Pick<LoosterPurchaseDocument, 'name' | 'type' | 'cost' | 'set' | 'set_name' | 'cards' | 'date' | 'priceEuro'>> {
  id: string
  playerName: string
  /** Asked to be returned: waiting for an admin, or denied. */
  returnRequest?: PurchaseReturnRequest
  /** A Looster with a witness: pending until they (or an admin) confirm it. */
  witness?: LoosterWitness
  createdAt?: string
  updatedAt?: string
}

export function formatPurchaseDate(value: string | Date | null | undefined) {
  if (!value) return ''

  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  // The German day: a day entered in a form (stored at midnight UTC) stays that day.
  return leagueDayOf(date)
}
