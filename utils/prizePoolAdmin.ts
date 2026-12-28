import type { PrizePoolRules, PrizePoolStatus } from '~/utils/prizePoolCalc'
import type { PrizePoolCeremony } from '~/utils/prizePoolDraft'

/** What an admin decided about a player; everyone else is active, at their place in the table. */
export interface PrizePoolPlayerSetting {
  /** The player's name key. */
  id: string
  status: PrizePoolStatus
  /** Set by hand; null follows the league table. */
  rank: number | null
}

/** The market price of a product, for every item of it (key: utils/prizePoolProducts). */
export interface PrizePoolPrice {
  key: string
  priceEuro: number | null
  cardmarketUrl: string
  /** scryfall: suggested by Scryfall, not yet confirmed by an admin. cost: the average purchase price. */
  source: 'admin' | 'scryfall' | 'cost'
}

/** What the admin page "Prize Pool" keeps next to the items (server/models/PrizePoolCalc). */
export interface PrizePoolAdminState {
  rules: PrizePoolRules
  /** The day the market prices are taken; empty until one is chosen. */
  valuationDate: string
  players: PrizePoolPlayerSetting[]
  prices: PrizePoolPrice[]
  ceremony: PrizePoolCeremony | null
}

export interface PrizePoolAdminChange {
  rules?: PrizePoolRules
  valuationDate?: string
  player?: PrizePoolPlayerSetting
  prices?: Array<Pick<PrizePoolPrice, 'key'> & Partial<PrizePoolPrice>>
}
