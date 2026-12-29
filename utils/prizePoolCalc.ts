// The prize budgets of the league's prize pool: who gets how much of it at the
// prize-giving. Everything is in whole cents.
//
// 1. Sport: players of the lower half give up part of what they contributed (the
//    levy); it becomes the bonus of the upper half.
// 2. Market: the pool is valued anew. Every budget changes by the same factor.

export type PrizePoolModel = 'progressive' | 'classic' | 'none'
export type PrizePoolCurve = 'linear' | 'geometric'
export type PrizePoolStatus = 'active' | 'waived'

export const PRIZE_POOL_MODEL_LABELS: Record<PrizePoolModel, string> = {
  progressive: 'Progressive by rank',
  classic: 'Classic base share',
  none: 'Contributions only',
}
export const PRIZE_POOL_CURVE_LABELS: Record<PrizePoolCurve, string> = { linear: 'Linear', geometric: 'Exponential' }
export const PRIZE_POOL_STATUS_LABELS: Record<PrizePoolStatus, string> = { active: 'Active', waived: 'Waived' }

export interface PrizePoolRules {
  model: PrizePoolModel
  /** The part of their contribution everyone keeps at least (0–1), before the market step. */
  baseShare: number
  levyCurve: PrizePoolCurve
  /** Exponential levy: each worse rank pays this many times the rate of the one above. */
  levyBase: number
  bonusCurve: PrizePoolCurve
  /** Exponential bonus: each better rank gets this many times the bonus of the one below. */
  bonusBase: number
}

/** As in the league rules, section 12.1. */
export const DEFAULT_PRIZE_POOL_RULES: PrizePoolRules = {
  model: 'progressive', baseShare: 0.75, levyCurve: 'geometric', levyBase: 1.5, bonusCurve: 'geometric', bonusBase: 1.75,
}

export function prizePoolRulesProblem(rules: PrizePoolRules): string | null {
  const inRange = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
  if (!Object.hasOwn(PRIZE_POOL_MODEL_LABELS, rules.model)) return 'Choose a distribution model.'
  if (!Object.hasOwn(PRIZE_POOL_CURVE_LABELS, rules.levyCurve) || !Object.hasOwn(PRIZE_POOL_CURVE_LABELS, rules.bonusCurve)) return 'Choose linear or exponential.'
  if (!inRange(rules.baseShare, 0, 1)) return 'The base share has to be between 0 and 100 %.'
  if (!inRange(rules.levyBase, 1, 100) || !inRange(rules.bonusBase, 1, 100)) return 'The factors have to be between 1 and 100.'
  return null
}

export interface PrizePoolPlayer {
  /** The player's name key. */
  id: string
  name: string
  rank: number
  status: PrizePoolStatus
}

export interface PrizePoolProductItem {
  id: string
  /** The product it is (utils/prizePoolProducts). */
  key: string
  /** The description, with " (German)" after a German one. */
  label: string
  /** Set for a German product only; older snapshots have none. */
  language?: 'de'
  contributions: Array<{ player: string, cents: number }>
  costCents: number
  /** Null while nobody has set it: the cost stands in for it. */
  marketCents: number | null
}

export interface PrizePoolBudgetRow extends PrizePoolPlayer {
  paid: number
  /** Null while the budgets cannot be worked out. */
  levyRate: number | null
  levy: number | null
  bonusShare: number | null
  bonus: number | null
  /** Budget at the prices the items were contributed for. */
  claim: number | null
  /** Budget at today's market prices: what a player can spend. */
  budget: number | null
}

export interface PrizePoolResult {
  costTotal: number
  marketTotal: number
  missingPrices: number
  bonusPool: number | null
  /** The part of the bonus pool from players who waived. */
  waivedPool: number
  rows: PrizePoolBudgetRow[]
  /** Nobody active in the upper half: the best active player gets the whole bonus. */
  fallbackBonus: boolean
  /** The budgets could be worked out (missing market prices only make them provisional). */
  calculable: boolean
  /** Nothing stands in the way of the prize-giving. */
  ready: boolean
  problems: string[]
}

export const sumOf = (values: number[]) => values.reduce((sum, value) => sum + value, 0)
export const itemValue = (item: Pick<PrizePoolProductItem, 'costCents' | 'marketCents'>) => item.marketCents ?? item.costCents
export const canReceive = (player: Pick<PrizePoolPlayer, 'status'>) => player.status !== 'waived'

/** Whole cents adding up to the total: rounded down, the cents left over go to the largest remainders. */
export function apportion(raw: number[], total: number) {
  const cents = raw.map(Math.floor)
  const order = raw.map((value, index) => ({ index, rest: value - cents[index]! })).sort((a, b) => b.rest - a.rest || a.index - b.index)
  const left = total - sumOf(cents)
  for (let step = 0; step < left; step++) cents[order[step % order.length]!.index]!++
  return cents
}

/**
 * As apportion, but nobody gets less than their floor: the cents the floors
 * take come from those furthest above what they are owed. Floors that do not
 * fit in the total are ignored.
 */
export function apportionAtLeast(raw: number[], total: number, floors: number[]) {
  if (sumOf(floors) > total) return apportion(raw, total)
  const cents = raw.map((value, index) => Math.max(Math.floor(value), floors[index]!))
  let left = total - sumOf(cents)
  if (left >= 0) {
    const order = raw.map((value, index) => ({ index, rest: value - cents[index]! })).sort((a, b) => b.rest - a.rest || a.index - b.index)
    for (let step = 0; step < left; step++) cents[order[step % order.length]!.index]!++
    return cents
  }
  while (left < 0) {
    const order = raw.map((value, index) => ({ index, over: cents[index]! - value }))
      .filter(({ index }) => cents[index]! > floors[index]!)
      .sort((a, b) => b.over - a.over || b.index - a.index)
    for (const { index } of order) {
      if (left >= 0) break
      cents[index]!--
      left++
    }
  }
  return cents
}

/**
 * The levies in whole cents, adding up to the exact pool where the caps allow:
 * nobody gives up more than their cap, so nobody but those who waive keeps
 * less than the base share, not even by a cent of rounding.
 */
function roundLevies(exactLevies: number[], caps: number[]) {
  const levies = exactLevies.map((levy, index) => Math.min(caps[index]!, Math.floor(levy + 1e-8)))
  const reachable = sumOf(exactLevies.map((levy, index) => Math.min(caps[index]!, Math.ceil(levy - 1e-8))))
  let left = Math.min(Math.round(sumOf(exactLevies)), reachable) - sumOf(levies)
  const order = exactLevies.map((levy, index) => ({ index, rest: levy - levies[index]! })).sort((a, b) => b.rest - a.rest || a.index - b.index)
  for (const { index } of order) {
    if (left <= 0) break
    if (levies[index]! >= caps[index]! || levies[index]! >= Math.ceil(exactLevies[index]! - 1e-8)) continue
    levies[index]!++
    left--
  }
  return levies
}

/** The most a player who keeps playing gives up: 1 − base share of what they paid, in whole cents rounded down. */
const levyCap = (cents: number, rules: PrizePoolRules) => Math.floor(cents * (1 - rules.baseShare) + 1e-8)

export function calcPrizePool(players: PrizePoolPlayer[], items: PrizePoolProductItem[], rules: PrizePoolRules): PrizePoolResult {
  const ranked = [...players].sort((a, b) => a.rank - b.rank)
  const costTotal = sumOf(items.map((item) => item.costCents))
  const marketTotal = sumOf(items.map(itemValue))
  const missingPrices = items.filter((item) => item.marketCents === null).length
  const contributions = items.flatMap((item) => item.contributions)
  const paid = ranked.map((player) => sumOf(contributions.filter((entry) => entry.player === player.id).map((entry) => entry.cents)))

  const problems: string[] = []
  const rulesProblem = prizePoolRulesProblem(rules)
  if (rulesProblem) problems.push(rulesProblem)
  if (!items.length) problems.push('The prize pool is empty.')
  if (!ranked.length || ranked.some((player, index) => player.rank !== index + 1)) problems.push('Every player needs a rank of their own, from 1 on without gaps.')
  if (sumOf(paid) !== costTotal) problems.push('Some items belong to nobody in the league. Give them to a player first.')

  let sport: SportResult | null = null
  if (!problems.length) {
    sport = ranked.every((player) => player.status === 'active') ? sportAllActive(ranked, paid, rules) : sportWithWaivers(ranked, paid, rules)
    if (sport.problem) {
      problems.push(sport.problem)
      sport = null
    }
  }
  // At today's prices too, nobody who plays on drops below the base share of what their items are worth now.
  const budgets = sport && apportionAtLeast(
    marketClaims(ranked, sport, costTotal, marketTotal),
    marketTotal,
    ranked.map((player, index) => (canReceive(player) && costTotal > 0
      ? Math.ceil(paid[index]! * rules.baseShare * marketTotal / costTotal - 1e-8)
      : 0)),
  )
  if (missingPrices) problems.push(`${missingPrices} ${missingPrices === 1 ? 'item has' : 'items have'} no market price yet.`)

  return {
    costTotal,
    marketTotal,
    missingPrices,
    bonusPool: sport ? sumOf(sport.levies) : null,
    waivedPool: sport ? sumOf(sport.levies.filter((_levy, index) => ranked[index]!.status !== 'active')) : 0,
    fallbackBonus: sport?.fallbackBonus ?? false,
    calculable: Boolean(sport),
    ready: problems.length === 0,
    problems,
    rows: ranked.map((player, index) => ({
      ...player,
      paid: paid[index]!,
      levyRate: sport?.rates[index] ?? null,
      levy: sport?.levies[index] ?? null,
      bonusShare: sport?.shares[index] ?? null,
      bonus: sport?.bonuses[index] ?? null,
      claim: sport?.claims[index] ?? null,
      budget: budgets?.[index] ?? null,
    })),
  }
}

interface SportResult {
  rates: number[]
  levies: number[]
  shares: number[]
  bonuses: number[]
  claims: number[]
  /** What the market step scales. */
  exactClaims: number[]
  weights: number[]
  fallbackBonus?: boolean
  problem?: string
}

/** Today's claims: all by the same factor. A pool that cost nothing is split by weight. */
function marketClaims(players: PrizePoolPlayer[], sport: SportResult, costTotal: number, marketTotal: number) {
  if (costTotal > 0) return sport.exactClaims.map((claim) => claim * marketTotal / costTotal)
  const total = sumOf(sport.weights)
  return players.map((_player, index) => marketTotal * sport.weights[index]! / total)
}

/** The rate a rank of the lower half gives up; the last rank pays the full 1 − base share. */
function levyRate(rank: number, count: number, rules: PrizePoolRules) {
  const middle = (count + 1) / 2
  if (count <= 1 || rank <= middle) return 0
  return (1 - rules.baseShare) * (rules.levyCurve === 'geometric'
    ? rules.levyBase ** (rank - count)
    : (rank - middle) / (count - middle))
}

const shareOut = (weights: number[]) => {
  const total = sumOf(weights)
  return weights.map((weight) => (total ? weight / total : 0))
}

function bonusWeight(rank: number, places: number, rules: PrizePoolRules) {
  return rules.bonusCurve === 'linear' ? places - rank + 1 : rules.bonusBase ** (1 - rank)
}

function sportAllActive(players: PrizePoolPlayer[], paid: number[], rules: PrizePoolRules): SportResult {
  const count = players.length
  const weights = players.map((player) => bonusWeight(player.rank, count, rules))
  const none = players.map(() => 0)

  if (rules.model === 'none') {
    return { rates: none, levies: none, shares: none, bonuses: none, claims: paid, exactClaims: paid, weights }
  }

  const progressive = rules.model === 'progressive'
  const topPlaces = Math.floor(count / 2)
  const rates = players.map((player) => progressive ? levyRate(player.rank, count, rules) : 1 - rules.baseShare)
  const shares = shareOut(progressive
    ? players.map((player) => player.rank <= topPlaces ? bonusWeight(player.rank, topPlaces, rules) : 0)
    : weights)
  const exactLevies = paid.map((cents, index) => cents * rates[index]!)
  const exactClaims = paid.map((cents, index) => cents - exactLevies[index]! + sumOf(exactLevies) * shares[index]!)

  let levies: number[]
  let claims: number[]
  if (progressive) {
    // The levies are fixed in whole cents first: the bonus curve never changes the pool it shares out.
    levies = roundLevies(exactLevies, paid.map((cents) => levyCap(cents, rules)))
    const pool = sumOf(levies)
    const bonuses = apportion(shares.map((share) => share * pool), pool)
    claims = paid.map((cents, index) => cents - levies[index]! + bonuses[index]!)
  } else {
    // Nobody's claim is rounded below the base share of what they paid.
    claims = apportionAtLeast(exactClaims, sumOf(paid), paid.map((cents) => cents - levyCap(cents, rules)))
    levies = exactLevies.map((levy, index) => Math.max(Math.floor(levy + 1e-8), paid[index]! - claims[index]!))
  }
  const bonuses = claims.map((claim, index) => claim - paid[index]! + levies[index]!)
  return { rates, levies, shares, bonuses, claims, exactClaims, weights }
}

/** Someone waived: they keep their rank, so nobody else's levy changes. */
function sportWithWaivers(players: PrizePoolPlayer[], paid: number[], rules: PrizePoolRules): SportResult {
  const count = players.length
  const maxLevy = 1 - rules.baseShare
  const progressive = rules.model === 'progressive' && count > 1
  const rates = players.map((player) => {
    if (player.status === 'waived') return 1
    if (rules.model === 'classic') return maxLevy
    return progressive ? levyRate(player.rank, count, rules) : 0
  })

  // Nobody but those who waive ever drops below the base share, not even by the rounding.
  const exactLevies = paid.map((cents, index) => cents * rates[index]!)
  const levies = roundLevies(exactLevies, paid.map((cents, index) => players[index]!.status === 'waived' ? cents : levyCap(cents, rules)))
  const pool = sumOf(levies)

  // The bonus goes to active players in a bonus place, or else to the best active one.
  const places = progressive ? Math.floor(count / 2) : count
  const active = players.filter((player) => player.status === 'active')
  const inBonusPlace = active.filter((player) => player.rank <= places)
  const fallbackBonus = pool > 0 && !inBonusPlace.length && active.length > 0
  const receivers = new Set(fallbackBonus ? active.slice(0, 1) : inBonusPlace)
  let bonusWeights = players.map((player, index) => {
    if (!receivers.has(player)) return 0
    if (fallbackBonus) return 1
    return rules.model === 'none' ? paid[index]! : bonusWeight(player.rank, places, rules)
  })
  if (sumOf(bonusWeights) === 0) bonusWeights = players.map((player) => receivers.has(player) ? 1 : 0)
  const shares = shareOut(bonusWeights)

  const weights = players.map((player) => canReceive(player) ? 1 : 0)
  let problem: string | undefined
  if (!sumOf(weights)) problem = 'At least one player has to be able to receive prizes.'
  else if (pool > 0 && !receivers.size) problem = 'There is a bonus pool but no active player to receive it.'
  if (problem) return { rates, levies, shares, bonuses: [], claims: [], exactClaims: [], weights, problem }

  const bonuses = apportion(shares.map((share) => share * pool), pool)
  const claims = paid.map((cents, index) => cents - levies[index]! + bonuses[index]!)
  return { rates, levies, shares, bonuses, claims, exactClaims: claims, weights, fallbackBonus }
}

/**
 * Everyone's rank: the league table's order, except for players an admin gave a rank.
 * The others fill the ranks left over, so there is never a gap or a double.
 */
export function resolvePrizePoolRanks(order: string[], manualRanks: ReadonlyMap<string, number>) {
  const taken = new Map<number, string>()
  for (const id of order) {
    const rank = manualRanks.get(id)
    if (rank !== undefined && rank >= 1 && rank <= order.length && !taken.has(rank)) taken.set(rank, id)
  }
  const placed = new Set(taken.values())
  const others = order.filter((id) => !placed.has(id))
  const ranks = new Map<string, number>()
  for (let rank = 1; rank <= order.length; rank++) ranks.set(taken.get(rank) ?? others.shift()!, rank)
  return ranks
}
