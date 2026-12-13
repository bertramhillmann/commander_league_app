import type { CardPrinting } from '~/utils/cardpool'
import type { PrintingMethod } from './printingSearch'

/** One physical card the player scanned in this session. */
export interface ScannedCard {
  uid: string
  name: string
  /** The camera's picture, shown until the card image is known. */
  thumbnail: string
  /** resolving: looking for the printing. failed: that failed (the card is still added by name). */
  status: 'resolving' | 'ready' | 'failed'
  printing?: CardPrinting
  setName?: string
  imageUrl?: string | null
  /** True when the printing was read off the card, matched by picture or chosen; false for a guess. */
  exact?: boolean
  /** How the printing was found; 'chosen' when the player picked it. */
  method?: PrintingMethod | 'chosen'
  /** Picture scores of the best and the next printing (debug). */
  score?: number
  runnerUp?: number
}

export interface ScanSaveResult {
  added: number
  cards: number
}
