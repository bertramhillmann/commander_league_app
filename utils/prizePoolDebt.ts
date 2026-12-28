import type { LeagueSeasonRange, ResolvedLeagueSettings } from '~/utils/leagueSettings'
import { activeSeasonRanges, daysBetween, dayOf, formatDay, REMINDER_DAYS } from '~/utils/leagueTimeline'

// A player's prize-pool balance: what they contributed to the prize pool minus the
// share of their purchases' euro prices they owe it (admin page "Shop"). Below zero
// they owe it. A season change is the deadline: whatever a player owes for purchases
// dated before a new season begins has to be settled, or they buy no Loosters in it.
// Season 1 has no deadline before it; the last day of the old season still counts.

type SettlementSettings = Pick<ResolvedLeagueSettings, 'seasons' | 'shop'>

export interface PrizePoolPurchase {
  priceEuro?: number | null
  /** YYYY-MM-DD; purchases without a date count as old. */
  date?: string | null
}

const toCents = (value: number) => Math.round(value * 100) / 100

// One for all calls: making the formatter takes far longer than formatting with it.
const euroFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })

export function formatEuro(value: number) {
  return euroFormat.format(value)
}

/** Contributed minus owed, in euro; only purchases dated before `before` (YYYY-MM-DD) when it is given. */
export function prizePoolBalance(contributedEuro: number, purchases: PrizePoolPurchase[], sharePercent: number, before?: string) {
  const owedEuro = purchases
    .filter((purchase) => !before || (purchase.date ?? '') < before)
    .reduce((sum, purchase) => sum + Number(purchase.priceEuro ?? 0), 0) * sharePercent / 100
  return toCents(contributedEuro - owedEuro)
}

/** The latest season change that has passed: the start of Season 2 or later. Null before Season 2. */
export function passedSeasonChange(settings: Pick<ResolvedLeagueSettings, 'seasons'>, now: number): LeagueSeasonRange | null {
  return activeSeasonRanges(settings).filter((season) => season.index > 0 && season.startMs <= now).at(-1) ?? null
}

/** The next season change, when it is a week away or less: players who owe are reminded of it daily. */
export function upcomingSeasonChange(settings: Pick<ResolvedLeagueSettings, 'seasons'>, now: number) {
  const today = dayOf(now)
  const season = activeSeasonRanges(settings).find((entry) => entry.index > 0 && entry.startDate > today)
  if (!season) return null
  const daysLeft = daysBetween(today, season.startDate)
  return daysLeft <= REMINDER_DAYS ? { season, daysLeft } : null
}

export interface LoosterDebtBlock {
  /** The season whose start the debt was due by. */
  season: LeagueSeasonRange
  /** Below zero: what is still owed. */
  balanceEuro: number
}

/** Why a player may not buy a Looster now: prize-pool debt from before the season change. Null when they may. */
export function loosterDebtBlock(
  settings: SettlementSettings,
  now: number,
  contributedEuro: number,
  purchases: PrizePoolPurchase[],
): LoosterDebtBlock | null {
  const season = passedSeasonChange(settings, now)
  if (!season) return null
  const balanceEuro = prizePoolBalance(contributedEuro, purchases, settings.shop.loosterPrizePoolShare, season.startDate)
  return balanceEuro < 0 ? { season, balanceEuro } : null
}

export function loosterDebtMessage(block: LoosterDebtBlock, own = true) {
  const who = own ? 'You owe' : 'This player owes'
  return `${who} the prize pool ${formatEuro(-block.balanceEuro)} from before ${block.season.label} (${formatDay(block.season.startDate)}). `
    + 'No Loosters until the prize-pool balance is back at 0.'
}
