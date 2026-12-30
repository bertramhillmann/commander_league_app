import { cardNameKey, type CardPrinting } from './cardpool'
import { L_POINT_CENTS } from './cardValue'

// Cross trades (@resolve-wants): several players trade in a loop, each giving a card nobody
// uses (not in a deck or Maybeboard) to a player who has it on their wantlist. Example: you
// want a card of A, A wants one of B, B one of C and C one of yours. All players confirm one
// cross trade; once complete it splits into ordinary two-player trades (see server/utils/crossTrades).
// Everything here is pure, so the server can plan a cross trade and check one it is sent alike.

/** Up to this much less value than a player gives is fine; past it, L-Points even it out. */
export const CROSS_TRADE_TOLERANCE = 0.3
/** A player who gives cards and gets only L-Points gets this much of the cards' value. */
export const CROSS_TRADE_SELLER_BONUS = 1.25
/** Players who must receive cards in a cross trade before one more may be paid in L-Points only. */
export const CROSS_TRADE_SELLER_MIN_RECEIVERS = 3
/** Players in one loop, the one asking included. */
export const CROSS_TRADE_MAX_LOOP = 5
/** Loops looked at per wanted card, so a dense league still answers quickly. */
const MAX_LOOPS_EXPLORED = 20_000

export interface CrossTradeCard {
  name: string
  printing?: CardPrinting
  /** Cardmarket trend price, null when unknown (counts as 0). */
  valueCents: number | null
}

/** One player as the planner sees them. */
export interface CrossTradePlayer {
  key: string
  name: string
  /** Card name keys on their wantlist. */
  wants: string[]
  /** Copies they can give: not needed by a deck or Maybeboard, regular, tradable. */
  free: Array<CrossTradeCard & { key: string, count: number }>
  /** L-Points they have left. */
  points: number
}

/** One card going from one player to another (player keys). */
export interface CrossTradeTransfer {
  from: string
  to: string
  card: CrossTradeCard
}

/** What two players of a cross trade give each other: one ordinary trade once it completes. */
export interface CrossTradePair {
  /** The player listed first in the cross trade (the one asking comes first). */
  a: string
  b: string
  aGives: CrossTradeCard[]
  bGives: CrossTradeCard[]
  /** L-Points a gives b, and b gives a (at most one of them is not 0). */
  aPays: number
  bPays: number
}

export interface CrossTradeBalance {
  key: string
  givenCents: number
  receivedCents: number
  /** L-Points received, negative when paid. */
  points: number
  /** receivedCents − givenCents + the L-Points in cents. */
  netCents: number
}

export interface CrossTradeSettlement {
  pairs: CrossTradePair[]
  balances: CrossTradeBalance[]
  /** The player paid in L-Points only, if any. */
  seller?: string
}

/** A cross trade as its players see it (names are internal names; clients show display names). */
export interface CrossTradeRecord {
  /** Absent for a proposal not sent yet (status 'plan'). */
  id?: string
  createdBy: string
  status: 'plan' | 'open' | 'closed'
  outcome?: 'completed' | 'cancelled'
  closedBy?: string
  participants: Array<{
    name: string
    confirmed: boolean
    givenCents: number
    receivedCents: number
    /** L-Points received, negative when paid. */
    points: number
    netCents: number
    /** Paid in L-Points only. */
    seller?: boolean
  }>
  /** The two-player trades it splits into. */
  pairs: Array<{ a: string, b: string, aGives: CrossTradeCard[], bGives: CrossTradeCard[], aPays: number, bPays: number }>
  /** Every card and who gives it to whom: sent back as it is to propose a plan. */
  transfers: Array<{ from: string, to: string, card: CrossTradeCard }>
  /** The completed two-player trades, once it completed. */
  tradeIds?: string[]
  createdAt?: string
}

const cents = (card: CrossTradeCard) => card.valueCents ?? 0

/** Each player's given and received value. */
function totals(keys: string[], transfers: CrossTradeTransfer[]) {
  const given = new Map(keys.map((key) => [key, 0]))
  const received = new Map(keys.map((key) => [key, 0]))
  for (const transfer of transfers) {
    given.set(transfer.from, (given.get(transfer.from) ?? 0) + cents(transfer.card))
    received.set(transfer.to, (received.get(transfer.to) ?? 0) + cents(transfer.card))
  }
  return { given, received }
}

/** The player who gives cards but receives none, if one does. */
export function crossTradeSeller(transfers: CrossTradeTransfer[]) {
  const receivers = new Set(transfers.map((transfer) => transfer.to))
  return [...new Set(transfers.map((transfer) => transfer.from))].find((key) => !receivers.has(key))
}

/** Loss beyond the tolerance: gave value and got back less than 70 % of it. */
const unfair = (given: number, received: number) => given > 0 && (given - received) / given > CROSS_TRADE_TOLERANCE

/**
 * The value in cents each player gets (positive) or pays (negative) in L-Points.
 * - With a seller: they get 125 % of their cards' value; everyone else ends up with
 *   the same net value, so each carries an equal share of the trade's imbalance and of the bonus.
 * - Otherwise: a player who lost more than the tolerance is made whole, paid by those who
 *   gained, in proportion to their gain. Players within the tolerance get nothing.
 */
function compensation(keys: string[], transfers: CrossTradeTransfer[]) {
  const { given, received } = totals(keys, transfers)
  const result = new Map(keys.map((key) => [key, 0]))
  const seller = crossTradeSeller(transfers)

  if (seller) {
    const owed = Math.round(given.get(seller)! * CROSS_TRADE_SELLER_BONUS)
    result.set(seller, owed)
    const others = keys.filter((key) => key !== seller)
    const net = (key: string) => received.get(key)! - given.get(key)!
    const share = (others.reduce((sum, key) => sum + net(key), 0) - owed) / others.length
    for (const key of others) result.set(key, share - net(key))
    return result
  }

  const losses = keys.filter((key) => unfair(given.get(key)!, received.get(key)!))
  if (!losses.length) return result
  const owed = losses.reduce((sum, key) => sum + given.get(key)! - received.get(key)!, 0)
  const gains = keys
    .map((key) => [key, received.get(key)! - given.get(key)!] as const)
    .filter(([, gain]) => gain > 0)
  const gained = gains.reduce((sum, [, gain]) => sum + gain, 0)
  if (gained <= 0) return result
  for (const key of losses) result.set(key, given.get(key)! - received.get(key)!)
  for (const [key, gain] of gains) result.set(key, -owed * gain / gained)
  return result
}

/** Players who exchange cards, both ways: L-Points only travel between them. */
function cardNeighbours(transfers: CrossTradeTransfer[]) {
  const neighbours = new Map<string, Set<string>>()
  const link = (a: string, b: string) => {
    if (!neighbours.has(a)) neighbours.set(a, new Set())
    neighbours.get(a)!.add(b)
  }
  for (const { from, to } of transfers) {
    link(from, to)
    link(to, from)
  }
  return neighbours
}

function shortestPath(neighbours: Map<string, Set<string>>, from: string, to: string) {
  const previous = new Map<string, string | null>([[from, null]])
  const queue = [from]
  while (queue.length) {
    const current = queue.shift()!
    if (current === to) break
    for (const next of neighbours.get(current) ?? []) {
      if (previous.has(next)) continue
      previous.set(next, current)
      queue.push(next)
    }
  }
  if (!previous.has(to)) return null
  const path = [to]
  while (previous.get(path[0]!)) path.unshift(previous.get(path[0]!)!)
  return path
}

/**
 * The L-Points of a cross trade and the two-player trades it splits into. Payments go
 * only between players who also exchange cards (routed through others where needed), so
 * no trade it splits into is one of L-Points only. `keys` orders the players.
 */
export function settleCrossTrade(keys: string[], transfers: CrossTradeTransfer[]): CrossTradeSettlement {
  const order = new Map(keys.map((key, index) => [key, index]))
  const pairKey = (x: string, y: string) => (order.get(x)! < order.get(y)! ? `${x}\n${y}` : `${y}\n${x}`)

  // Who pays whom, in cents: largest payers to largest receivers.
  const wanted = compensation(keys, transfers)
  const payers = keys.filter((key) => wanted.get(key)! < 0).map((key) => ({ key, left: -wanted.get(key)! })).sort((x, y) => y.left - x.left)
  const takers = keys.filter((key) => wanted.get(key)! > 0).map((key) => ({ key, left: wanted.get(key)! })).sort((x, y) => y.left - x.left)
  const neighbours = cardNeighbours(transfers)
  /** pairKey → cents the first of the pair pays the second (negative: the other way). */
  const flow = new Map<string, number>()
  for (const payer of payers) {
    for (const taker of takers) {
      const amount = Math.min(payer.left, taker.left)
      if (amount <= 0) continue
      payer.left -= amount
      taker.left -= amount
      const path = shortestPath(neighbours, payer.key, taker.key) ?? [payer.key, taker.key]
      for (let index = 1; index < path.length; index++) {
        const [from, to] = [path[index - 1]!, path[index]!]
        const key = pairKey(from, to)
        const sign = key.startsWith(`${from}\n`) ? 1 : -1
        flow.set(key, (flow.get(key) ?? 0) + sign * amount)
      }
    }
  }

  const pairs = new Map<string, CrossTradePair>()
  const pairOf = (x: string, y: string) => {
    const key = pairKey(x, y)
    if (!pairs.has(key)) {
      const [a, b] = key.split('\n') as [string, string]
      pairs.set(key, { a, b, aGives: [], bGives: [], aPays: 0, bPays: 0 })
    }
    return pairs.get(key)!
  }
  for (const transfer of transfers) {
    const pair = pairOf(transfer.from, transfer.to)
    ;(pair.a === transfer.from ? pair.aGives : pair.bGives).push(transfer.card)
  }
  for (const [key, amount] of flow) {
    const points = Math.round(Math.abs(amount) / L_POINT_CENTS)
    if (!points) continue
    const [a, b] = key.split('\n') as [string, string]
    const pair = pairOf(a, b)
    if (amount > 0) pair.aPays = points
    else pair.bPays = points
  }

  const sorted = [...pairs.values()].sort((x, y) => order.get(x.a)! - order.get(y.a)! || order.get(x.b)! - order.get(y.b)!)
  const seller = crossTradeSeller(transfers)
  return { pairs: sorted, balances: crossTradeBalances(keys, transfers, sorted), ...(seller ? { seller } : {}) }
}

/** What each player gives, gets and pays in a cross trade, from its cards and the L-Points of its pairs. */
export function crossTradeBalances(
  keys: string[],
  transfers: CrossTradeTransfer[],
  pairs: Array<Pick<CrossTradePair, 'a' | 'b' | 'aPays' | 'bPays'>>,
): CrossTradeBalance[] {
  const { given, received } = totals(keys, transfers)
  const points = new Map(keys.map((key) => [key, 0]))
  for (const pair of pairs) {
    points.set(pair.a, (points.get(pair.a) ?? 0) + pair.bPays - pair.aPays)
    points.set(pair.b, (points.get(pair.b) ?? 0) + pair.aPays - pair.bPays)
  }
  return keys.map((key) => ({
    key,
    givenCents: given.get(key)!,
    receivedCents: received.get(key)!,
    points: points.get(key)!,
    netCents: Math.round(received.get(key)! - given.get(key)! + points.get(key)! * L_POINT_CENTS),
  }))
}

/** Players in the order they show: the one asking first, then by when they join. */
export function crossTradeOrder(asking: string, transfers: CrossTradeTransfer[]) {
  const keys = [asking]
  for (const { from, to } of transfers) {
    if (!keys.includes(from)) keys.push(from)
    if (!keys.includes(to)) keys.push(to)
  }
  return keys
}

/**
 * Why these transfers are not a valid cross trade for `asking` today, or null when they are.
 * Checks the cards (still free, still wanted), who gives and receives, and the L-Points.
 */
export function checkCrossTrade(
  players: CrossTradePlayer[],
  asking: string,
  transfers: CrossTradeTransfer[],
  { points = true }: { points?: boolean } = {},
): string | null {
  const byKey = new Map(players.map((player) => [player.key, player]))
  if (!transfers.length) return 'There is nothing in this cross trade'
  const taken = new Map<string, number>()
  const received = new Set<string>()
  for (const { from, to, card } of transfers) {
    const giver = byKey.get(from)
    const receiver = byKey.get(to)
    if (!giver || !receiver || from === to) return 'A player of this cross trade is not available'
    const key = cardNameKey(card.name)
    const copy = giver.free.find((entry) => entry.key === key)
    const count = (taken.get(`${from}\n${key}`) ?? 0) + 1
    if (!copy || count > copy.count) return `${giver.name} has no free copy of ${card.name} any more`
    taken.set(`${from}\n${key}`, count)
    if (!receiver.wants.includes(key) || received.has(`${to}\n${key}`)) return `${receiver.name} no longer wants ${card.name}`
    received.add(`${to}\n${key}`)
  }
  const receivers = new Set(transfers.map((transfer) => transfer.to))
  const givers = new Set(transfers.map((transfer) => transfer.from))
  if (!receivers.has(asking)) return 'You receive no card in this cross trade'
  if ([...receivers].some((key) => !givers.has(key))) return 'Everyone who receives cards has to give cards, too'
  const sellers = [...givers].filter((key) => !receivers.has(key))
  if (sellers.length > 1) return 'Only one player may be paid in L-Points only'
  if (sellers.length && receivers.size < CROSS_TRADE_SELLER_MIN_RECEIVERS) {
    return `A player paid in L-Points only needs ${CROSS_TRADE_SELLER_MIN_RECEIVERS} others who receive cards`
  }
  if (!points) return null
  const { balances } = settleCrossTrade(crossTradeOrder(asking, transfers), transfers)
  const short = balances.find((balance) => balance.points < 0 && byKey.get(balance.key)!.points < -balance.points)
  if (short) return `${byKey.get(short.key)!.name} does not have enough L-Points for this cross trade`
  return null
}

type Supply = Map<string, Map<string, CrossTradeCard & { key: string, count: number }>>

/**
 * The cross trade that gets `asking` the most cards of their wantlist: loops of up to
 * CROSS_TRADE_MAX_LOOP players through them, preferring loops that need no L-Points, then
 * short loops, then even ones. With loops of at least CROSS_TRADE_SELLER_MIN_RECEIVERS
 * players, one more player may sell them cards for L-Points. Null when nothing is possible.
 */
export function planCrossTrade(players: CrossTradePlayer[], asking: string): CrossTradeTransfer[] | null {
  const byKey = new Map(players.map((player) => [player.key, player]))
  const me = byKey.get(asking)
  if (!me) return null
  const supply: Supply = new Map(players.map((player) => [
    player.key,
    new Map(player.free.filter((card) => card.count > 0).map((card) => [card.key, { ...card }])),
  ]))
  const wants = new Map(players.map((player) => [player.key, new Set(player.wants)]))

  /** Cards `from` can give `to` right now. */
  const offers = (from: string, to: string) =>
    [...(supply.get(from)?.values() ?? [])].filter((card) => card.count > 0 && wants.get(to)?.has(card.key))
  const canGive = (from: string, to: string) => from !== to && offers(from, to).length > 0

  /** Fewest steps from each player to `target` along gives. */
  const distancesTo = (target: string) => {
    const distance = new Map([[target, 0]])
    const queue = [target]
    while (queue.length) {
      const current = queue.shift()!
      for (const player of players) {
        if (distance.has(player.key) || !canGive(player.key, current)) continue
        distance.set(player.key, distance.get(current)! + 1)
        queue.push(player.key)
      }
    }
    return distance
  }

  /** The card of `options` closest in value to `target`; priced cards first. */
  const closest = <T extends CrossTradeCard>(options: T[], target: number): T => [...options].sort((x, y) =>
    Number(x.valueCents === null) - Number(y.valueCents === null) || Math.abs(cents(x) - target) - Math.abs(cents(y) - target))[0]!

  type Loop = { transfers: CrossTradeTransfer[], needsPoints: boolean, players: number, worst: number }
  const rate = (transfers: CrossTradeTransfer[]): Loop => {
    const keys = crossTradeOrder(asking, transfers)
    const { given, received } = totals(keys, transfers)
    let worst = 0
    let needsPoints = false
    for (const key of keys) {
      const g = given.get(key)!
      const r = received.get(key)!
      worst = Math.max(worst, Math.abs(g - r) / Math.max(g, r, 1))
      if (unfair(g, r)) needsPoints = true
    }
    return { transfers, needsPoints, players: keys.length, worst }
  }
  const better = (x: Loop, y: Loop) =>
    Number(x.needsPoints) - Number(y.needsPoints) || x.players - y.players || x.worst - y.worst

  /** The best loop in which `holder` gives `asking` the card `wanted`. */
  const bestLoop = (holder: string, wanted: CrossTradeCard & { key: string, count: number }) => {
    const distance = distancesTo(holder)
    let best: Loop | null = null
    let explored = 0
    const path = [asking]
    const walk = () => {
      if (explored >= MAX_LOOPS_EXPLORED) return
      const current = path[path.length - 1]!
      if (current === holder) {
        explored += 1
        const transfers: CrossTradeTransfer[] = []
        for (let index = 1; index < path.length; index++) {
          const [from, to] = [path[index - 1]!, path[index]!]
          const { key: _key, count: _count, ...card } = closest(offers(from, to), cents(wanted))
          transfers.push({ from, to, card })
        }
        const { key: _key, count: _count, ...card } = wanted
        transfers.push({ from: holder, to: asking, card })
        const loop = rate(transfers)
        if (!best || better(loop, best) < 0) best = loop
        return
      }
      for (const player of players) {
        const next = player.key
        if (next === asking || path.includes(next)) continue
        const steps = distance.get(next)
        // Players left after `next`, the loop closing back to `asking` included.
        if (steps === undefined || path.length + 1 + steps > CROSS_TRADE_MAX_LOOP) continue
        if (!canGive(current, next)) continue
        path.push(next)
        walk()
        path.pop()
      }
    }
    walk()
    return best as Loop | null
  }

  const take = (transfers: CrossTradeTransfer[]) => {
    for (const { from, to, card } of transfers) {
      const key = cardNameKey(card.name)
      const copy = supply.get(from)!.get(key)!
      copy.count -= 1
      wants.get(to)!.delete(key)
    }
  }

  const holdersOf = (key: string) => players.filter((player) => player.key !== asking && (supply.get(player.key)?.get(key)?.count ?? 0) > 0)
  // Hard to get first: the cards fewest players have, then the dearest.
  const targets = me.wants
    .map((key) => ({ key, holders: holdersOf(key) }))
    .filter((target) => target.holders.length)
    .sort((x, y) => x.holders.length - y.holders.length
      || Math.max(...y.holders.map((h) => cents(supply.get(h.key)!.get(y.key)!))) - Math.max(...x.holders.map((h) => cents(supply.get(h.key)!.get(x.key)!))))

  const loops: CrossTradeTransfer[][] = []
  for (const target of targets) {
    if (!wants.get(asking)!.has(target.key)) continue
    let best: Loop | null = null
    for (const holder of holdersOf(target.key)) {
      const loop = bestLoop(holder.key, supply.get(holder.key)!.get(target.key)!)
      if (loop && (!best || better(loop, best) < 0)) best = loop
    }
    if (!best) continue
    take(best.transfers)
    loops.push(best.transfers)
  }

  // One more player may sell the one asking cards for L-Points, once enough others receive cards.
  let sale: CrossTradeTransfer[] = []
  const inLoops = new Set(loops.flat().flatMap((transfer) => [transfer.from, transfer.to]))
  if (inLoops.size >= CROSS_TRADE_SELLER_MIN_RECEIVERS) {
    const sellers = players
      .filter((player) => !inLoops.has(player.key))
      .map((player) => ({
        player,
        cards: [...wants.get(asking)!].flatMap((key) => {
          const copy = supply.get(player.key)?.get(key)
          if (!copy || copy.count < 1) return []
          const { key: _key, count: _count, ...card } = copy
          return [card]
        }),
      }))
      .filter((entry) => entry.cards.length)
      .sort((x, y) => y.cards.length - x.cards.length
        || x.cards.reduce((sum, card) => sum + cents(card), 0) - y.cards.reduce((sum, card) => sum + cents(card), 0))
    if (sellers[0]) sale = sellers[0].cards.map((card) => ({ from: sellers[0]!.player.key, to: asking, card }))
  }

  // Drop what someone cannot pay for: the sale first, then the latest loop that player is in.
  for (;;) {
    const transfers = [...loops.flat(), ...sale]
    if (!transfers.length) return null
    const problem = checkCrossTrade(players, asking, transfers)
    if (!problem) return transfers
    const { balances } = settleCrossTrade(crossTradeOrder(asking, transfers), transfers)
    const short = balances.find((balance) => balance.points < 0 && byKey.get(balance.key)!.points < -balance.points)
    if (sale.length) {
      sale = []
      continue
    }
    const index = short ? loops.findLastIndex((loop) => loop.some((transfer) => transfer.from === short.key || transfer.to === short.key)) : -1
    loops.splice(index >= 0 ? index : loops.length - 1, 1)
  }
}
