import {
  calcPrizePool,
  canReceive,
  itemValue,
  sumOf,
  type PrizePoolBudgetRow,
  type PrizePoolPlayer,
  type PrizePoolProductItem,
  type PrizePoolRules,
} from '~/utils/prizePoolCalc'

// The prize-giving. Phase 1, the draft: in the order of the table each player picks one
// item they can afford, or passes. Phase 2, the lottery: once nobody can afford anything,
// or everyone passed for a whole round, the rest is raffled, the most valuable item first.
// A cent of budget left is a ticket.
//
// Only the frozen starting position and the log are stored; everything else is replayed.

export interface PrizePoolTicket { player: string, credits: number }

export type PrizePoolMove =
  | { kind: 'pick', player: string, item: string, credits: number, round: number, at: string }
  /** auto: the player could not afford anything. */
  | { kind: 'skip', player: string, round: number, at: string, auto?: true }
  | { kind: 'lottery', player: string, item: string, credits: number, at: string, tickets: PrizePoolTicket[], ticket: number }

export interface PrizePoolCeremony {
  startedAt: string
  startedBy: string
  valuationDate: string
  rules: PrizePoolRules
  players: PrizePoolPlayer[]
  items: PrizePoolProductItem[]
  log: PrizePoolMove[]
}

export interface PrizePoolDraftRow extends PrizePoolBudgetRow {
  /** Market value of the items won. */
  received: number
  spent: number
  remaining: number
}

export type PrizePoolPhase = 'draft' | 'lottery' | 'done' | 'blocked'

/** Active players by rank, then those who did not qualify by rank. */
export function draftOrder<T extends PrizePoolPlayer>(players: T[]) {
  return players.filter(canReceive).sort((a, b) =>
    Number(a.status !== 'active') - Number(b.status !== 'active') || a.rank - b.rank)
}

export function prizePoolDraft(ceremony: PrizePoolCeremony) {
  const { log } = ceremony
  const result = calcPrizePool(ceremony.players, ceremony.items, ceremony.rules)
  const byId = new Map(ceremony.items.map((item) => [item.id, item]))
  const awards = log.filter((move) => move.kind !== 'skip')
  const awarded = new Set(awards.map((move) => move.item))

  const rows = result.rows.map((row): PrizePoolDraftRow => {
    const own = awards.filter((move) => move.player === row.id)
    const spent = sumOf(own.map((move) => move.credits))
    return { ...row, spent, received: sumOf(own.map((move) => itemValue(byId.get(move.item)!))), remaining: (row.budget ?? 0) - spent }
  })
  const order = draftOrder(rows)
  const left = ceremony.items.filter((item) => !awarded.has(item.id))
    .sort((a, b) => itemValue(b) - itemValue(a) || a.label.localeCompare(b.label, 'de') || (a.id < b.id ? -1 : 1))

  const turns = log.filter((move) => move.kind !== 'lottery')
  const roundOver = turns.length > 0 && turns.length % order.length === 0
  const emptyRound = roundOver && turns.slice(-order.length).every((move) => move.kind === 'skip')
  const cheapest = left.at(-1)
  const affordable = Boolean(cheapest) && order.some((row) => row.remaining >= itemValue(cheapest!))
  const lotteryReason = log.some((move) => move.kind === 'lottery') ? 'started' as const
    : emptyRound ? 'empty-round' as const
      : !affordable ? 'unaffordable' as const : null

  const tickets: PrizePoolTicket[] = order.filter((row) => row.remaining > 0).map((row) => ({ player: row.id, credits: row.remaining }))
  const phase: PrizePoolPhase = !left.length ? 'done' : !lotteryReason ? 'draft' : tickets.length ? 'lottery' : 'blocked'

  return {
    result,
    rows,
    order,
    left,
    phase,
    lotteryReason,
    round: Math.floor(turns.length / order.length) + 1,
    turn: turns.length + 1,
    /** Whose turn it is, in the draft. */
    player: phase === 'draft' ? order[turns.length % order.length]! : null,
    /** The item raffled next, in the lottery. */
    next: phase === 'lottery' ? left[0]! : null,
    tickets,
    ticketTotal: sumOf(tickets.map((ticket) => ticket.credits)),
    given: sumOf(ceremony.items.filter((item) => awarded.has(item.id)).map(itemValue)),
    available: sumOf(left.map(itemValue)),
  }
}

/** Passes for players who cannot afford anything, up to the next one who can (or the lottery). */
function withAutoSkips(ceremony: PrizePoolCeremony, at: string): PrizePoolCeremony {
  let next = ceremony
  for (let step = 0; step < ceremony.players.length; step++) {
    const { player, left, round } = prizePoolDraft(next)
    if (!player || left.some((item) => itemValue(item) <= player.remaining)) break
    next = { ...next, log: [...next.log, { kind: 'skip', player: player.id, round, at, auto: true }] }
  }
  return next
}

export function startCeremony(start: Omit<PrizePoolCeremony, 'log'>) {
  return withAutoSkips({ ...start, log: [] }, start.startedAt)
}

export type PrizePoolAction = { kind: 'pick', item: string } | { kind: 'skip' } | { kind: 'lottery' } | { kind: 'undo' }

/**
 * The ceremony after an action, or why it is not possible.
 * drawTicket: a random whole number from 0 up to (not including) the ticket count.
 */
export function playCeremony(
  ceremony: PrizePoolCeremony,
  action: PrizePoolAction,
  at: string,
  drawTicket: (count: number) => number,
): PrizePoolCeremony | string {
  if (action.kind === 'undo') {
    // The automatic passes after a move go with it.
    const index = ceremony.log.findLastIndex((move) => !(move.kind === 'skip' && move.auto))
    return index < 0 ? 'There is nothing to undo.' : { ...ceremony, log: ceremony.log.slice(0, index) }
  }

  const { phase, player, round, left, next, tickets, ticketTotal } = prizePoolDraft(ceremony)
  if (action.kind === 'lottery') {
    if (phase !== 'lottery' || !next) return 'The lottery has not begun.'
    const ticket = drawTicket(ticketTotal)
    const winner = ticketWinner(tickets, ticket)
    const credits = Math.min(winner.credits, itemValue(next))
    return { ...ceremony, log: [...ceremony.log, { kind: 'lottery', player: winner.player, item: next.id, credits, at, tickets, ticket }] }
  }

  if (!player) return 'The draft is over.'
  if (action.kind === 'skip') {
    return withAutoSkips({ ...ceremony, log: [...ceremony.log, { kind: 'skip', player: player.id, round, at }] }, at)
  }
  const item = left.find((entry) => entry.id === action.item)
  if (!item) return 'This item is no longer available.'
  if (itemValue(item) > player.remaining) return 'This item costs more than the budget that is left.'
  return withAutoSkips({ ...ceremony, log: [...ceremony.log, { kind: 'pick', player: player.id, item: item.id, credits: itemValue(item), round, at }] }, at)
}

export function ticketWinner(tickets: PrizePoolTicket[], ticket: number): PrizePoolTicket {
  let rest = ticket
  for (const entry of tickets) {
    if (rest < entry.credits) return entry
    rest -= entry.credits
  }
  throw new Error('Unknown ticket')
}
