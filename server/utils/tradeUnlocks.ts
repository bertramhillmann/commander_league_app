import { Trade } from '../models/Trade'
import { Unlock } from '../models/Unlock'
import { isInLeagueScope, loadLeagueGameScope } from './leagueGames'
import { grantFirstUnlocks, type UnlockCandidate } from './unlocks'
import { noteCardpoolGrown } from './urza'

/**
 * The trade unlocks (utils/unlocks), both from completed trades in the order they closed:
 * - OUR cards ('bugsbunny'): the first player to have received cards from 7 different players.
 * - GIVE THE POOR ('robinhood'): the first player to have given L-Points to 7 different players.
 * - DO YOU PAY THE ONE ('rhystic'): the first player to receive exactly 1 L-Point in a trade.
 * - DEMONIC TUTOR ('demonic'): the first player to receive a card off their wantlist in a trade
 *   (the trade took it off their list: server/utils/wantlist removeReceivedFromWantlist). When
 *   one trade does that for two players while it is still free, the second gets 'demonic_2':
 *   the requester comes first, in a cross trade the participants' order. Only this way.
 * - VAMPIRIC TUTOR ('vampiric'): the first player to receive a card off their wantlist in a trade
 *   in which they gave L-Points and no cards (`onlyPoints`, worked out where the trade settles).
 * - TIME IS MONEY, MY FRIEND ('money'): the first player whose quick trade (offered with @trade in
 *   the chat, server/utils/quickTrades) was accepted and completed.
 * A completed cross trade is stored as the two-player trades it splits into, so it counts too.
 * Only trades closed in the league count (server/utils/leagueGames isInLeagueScope). Checked
 * after every completed trade (server/utils/trades, quickTrades, crossTrades); a player gets at
 * most one of the two at once (grantFirstUnlocks).
 */

export const TRADE_PARTNERS = 7

interface TradeSides {
  requester: string
  requesterKey: string
  owner: string
  ownerKey: string
  /** Cards the owner gives the requester. */
  requestedCards?: unknown[]
  /** Cards the requester gives the owner. */
  offeredCards?: unknown[]
  /** L-Points the owner gives the requester. */
  requestedPoints?: number | null
  /** L-Points the requester gives the owner. */
  offeredPoints?: number | null
}

type Player = { name: string, nameKey: string }
/** Who received a card off their wantlist; onlyPoints: they gave L-Points and no cards in that trade. */
export type WantedReceiver = Player & { onlyPoints?: boolean }

/** Who gave whom what in one trade: [giver, receiver] pairs. */
function handovers(trade: TradeSides, gave: (side: 'owner' | 'requester') => boolean) {
  const requester = { name: trade.requester, nameKey: trade.requesterKey }
  const owner = { name: trade.owner, nameKey: trade.ownerKey }
  const pairs: Array<[Player, Player]> = []
  if (gave('owner')) pairs.push([owner, requester])
  if (gave('requester')) pairs.push([requester, owner])
  return pairs
}

/** The first player to reach TRADE_PARTNERS distinct partners, counting `who` of each handover. */
function firstWithPartners(trades: readonly TradeSides[], gave: (trade: TradeSides, side: 'owner' | 'requester') => boolean, who: 'giver' | 'receiver') {
  const partners = new Map<string, Set<string>>()
  for (const trade of trades) {
    for (const [giver, receiver] of handovers(trade, side => gave(trade, side))) {
      const [player, partner] = who === 'receiver' ? [receiver, giver] : [giver, receiver]
      if (player.nameKey === partner.nameKey) continue
      const seen = partners.get(player.nameKey) ?? new Set<string>()
      seen.add(partner.nameKey)
      partners.set(player.nameKey, seen)
      if (seen.size >= TRADE_PARTNERS) return player
    }
  }
  return null
}

/** OUR cards: who first received cards from TRADE_PARTNERS players. Trades in the order they closed. */
export function firstCardCollector(trades: readonly TradeSides[]) {
  return firstWithPartners(trades, (trade, side) => (side === 'owner' ? trade.requestedCards : trade.offeredCards)?.length ? true : false, 'receiver')
}

/** Exactly one L-Point (they carry three decimals). */
const isOnePoint = (points: number | null | undefined) => Math.abs(Number(points ?? 0) - 1) < 1e-6

/** DO YOU PAY THE ONE: who first received exactly 1 L-Point in a trade. Trades in the order they closed. */
export function firstOnePointReceiver(trades: readonly TradeSides[]) {
  for (const trade of trades) {
    const [pair] = handovers(trade, side => isOnePoint(side === 'owner' ? trade.requestedPoints : trade.offeredPoints))
    if (pair && pair[0].nameKey !== pair[1].nameKey) return pair[1]
  }
  return null
}

/** GIVE THE POOR: who first gave L-Points to TRADE_PARTNERS players. Trades in the order they closed. */
export function firstPointGiver(trades: readonly TradeSides[]) {
  return firstWithPartners(trades, (trade, side) => Number(side === 'owner' ? trade.requestedPoints : trade.offeredPoints) > 0, 'giver')
}

const TRADE_UNLOCKS = ['bugsbunny', 'robinhood', 'rhystic'] as const

// Once all are owned, nothing more to watch.
let settled = false
// Once DEMONIC TUTOR is owned, demonic_2 can no longer be found either.
let tutorSettled = false

/**
 * DEMONIC TUTOR's candidates for one trade (`wanted`: who received a card off their wantlist, in
 * order). The first may take 'demonic'; the second may take it too (if the first got something
 * else first) or else 'demonic_2', which only exists for that second player of the same trade.
 */
export function tutorCandidates(wanted: ReadonlyArray<Player>): UnlockCandidate[] {
  const players = [...new Map(wanted.map(({ name, nameKey }) => [nameKey, { name, nameKey }])).values()]
  const [first, second] = players
  if (!first) return []
  return [
    { id: 'demonic', player: first },
    ...(second ? [{ id: 'demonic', player: second }, { id: 'demonic_2', player: second }] satisfies UnlockCandidate[] : []),
  ]
}

/** VAMPIRIC TUTOR's candidates for one trade: those who paid only L-Points for a wanted card. */
export function vampireCandidates(wanted: ReadonlyArray<WantedReceiver>): UnlockCandidate[] {
  return wanted.filter(player => player.onlyPoints).map(({ name, nameKey }) => ({ id: 'vampiric', player: { name, nameKey } }))
}

// Once VAMPIRIC TUTOR is owned, nothing more to watch for it.
let vampireSettled = false
// Once TIME IS MONEY, MY FRIEND is owned, nothing more to watch for it.
let moneySettled = false

async function isOwned(id: 'demonic' | 'vampiric') {
  const owned = Boolean(await Unlock.exists({ key: id, ownerKey: { $ne: null } }))
  if (owned && id === 'demonic') tutorSettled = true
  if (owned && id === 'vampiric') vampireSettled = true
  return owned
}

/** The wantlist unlocks one trade may hand out (`wanted`, in the trade's order). */
async function wantedCandidates(wanted: ReadonlyArray<WantedReceiver>, scope: Awaited<ReturnType<typeof loadLeagueGameScope>>) {
  // Like the other trade unlocks: only trades closed in the league count.
  if (!wanted.length || !isInLeagueScope(new Date(), scope)) return []
  const tutor = !tutorSettled && !(await isOwned('demonic')) ? tutorCandidates(wanted) : []
  const vampire = !vampireSettled && !(await isOwned('vampiric')) ? vampireCandidates(wanted) : []
  return [...tutor, ...vampire]
}

/**
 * Looks at the league's completed trades, and at who just received a card off their wantlist
 * (`wanted`). Cheap to call: does nothing once all its unlocks are owned.
 */
export async function checkTradeUnlocks(wanted: ReadonlyArray<WantedReceiver> = [], quickTradeFrom?: Player) {
  const opener = quickTradeFrom && !moneySettled ? quickTradeFrom : undefined
  if (settled && !opener && (!wanted.length || (tutorSettled && vampireSettled))) return
  const scope = await loadLeagueGameScope()
  const live = await wantedCandidates(wanted, scope)
  // TIME IS MONEY, MY FRIEND: the quick trade's opener, if it is still free (and in the league).
  if (opener && isInLeagueScope(new Date(), scope)) {
    if (await Unlock.exists({ key: 'money', ownerKey: { $ne: null } })) moneySettled = true
    else live.push({ id: 'money', player: { name: opener.name, nameKey: opener.nameKey } })
  }
  if (settled) {
    if (live.length) await grantFirstUnlocks(live)
    return
  }
  const trades = (await Trade.find({ status: 'closed', outcome: 'completed', demo: { $ne: true } })
    .sort({ closedAt: 1, _id: 1 })
    .select('requester requesterKey owner ownerKey requestedCards.name offeredCards.name requestedPoints offeredPoints closedAt')
    .lean())
    .filter(trade => isInLeagueScope(trade.closedAt, scope))
  const candidates: UnlockCandidate[] = []
  const collector = firstCardCollector(trades)
  const giver = firstPointGiver(trades)
  if (collector) candidates.push({ id: 'bugsbunny', player: collector })
  if (giver) candidates.push({ id: 'robinhood', player: giver })
  const one = firstOnePointReceiver(trades)
  if (one) candidates.push({ id: 'rhystic', player: one })
  // First, so the trade's own order decides who of its two is served first.
  candidates.unshift(...live)
  if (!candidates.length) return
  await grantFirstUnlocks(candidates)
  settled = await Unlock.countDocuments({ key: { $in: [...TRADE_UNLOCKS] }, ownerKey: { $ne: null } }) === TRADE_UNLOCKS.length
}

/**
 * For hooks right after a trade completed: never throws. `players`: those whose pools it may
 * have changed, checked for Urza's (server/utils/urza reads their pools). `wanted`: those who
 * received a card off their wantlist in it, in the trade's order (DEMONIC TUTOR). `quickTradeFrom`:
 * who offered it, when it was a quick trade (TIME IS MONEY, MY FRIEND).
 */
export function noteTradeCompleted(players: ReadonlyArray<Player> = [], wanted: ReadonlyArray<WantedReceiver> = [], quickTradeFrom?: Player) {
  void checkTradeUnlocks(wanted, quickTradeFrom).catch(error => console.error('[unlocks] Trade check failed', error))
  for (const player of players) noteCardpoolGrown(player)
}
