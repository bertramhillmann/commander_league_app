import { Trade } from '../models/Trade'
import { Unlock } from '../models/Unlock'
import { isInLeagueScope, loadLeagueGameScope } from './leagueGames'
import { grantFirstUnlocks, type UnlockCandidate } from './unlocks'

/**
 * The trade unlocks (utils/unlocks), both from completed trades in the order they closed:
 * - OUR cards ('bugsbunny'): the first player to have received cards from 7 different players.
 * - GIVE THE POOR ('robinhood'): the first player to have given L-Points to 7 different players.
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

/** GIVE THE POOR: who first gave L-Points to TRADE_PARTNERS players. Trades in the order they closed. */
export function firstPointGiver(trades: readonly TradeSides[]) {
  return firstWithPartners(trades, (trade, side) => Number(side === 'owner' ? trade.requestedPoints : trade.offeredPoints) > 0, 'giver')
}

// Once both are owned, nothing more to watch.
let settled = false

/** Looks at the league's completed trades. Cheap to call: does nothing once both unlocks are owned. */
export async function checkTradeUnlocks() {
  if (settled) return
  const scope = await loadLeagueGameScope()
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
  if (!candidates.length) return
  await grantFirstUnlocks(candidates)
  settled = await Unlock.countDocuments({ key: { $in: ['bugsbunny', 'robinhood'] }, ownerKey: { $ne: null } }) === 2
}

/** For hooks right after a trade completed: never throws. */
export function noteTradeCompleted() {
  void checkTradeUnlocks().catch(error => console.error('[unlocks] Trade check failed', error))
}
