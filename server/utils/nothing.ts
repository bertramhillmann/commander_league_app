import { CrossTrade } from '../models/CrossTrade'
import { Player } from '../models/Player'
import { Trade } from '../models/Trade'
import { Wantlist } from '../models/Wantlist'
import { isInLeagueScope, loadLeagueGameScope } from './leagueGames'
import { grantUnlock } from './unlocks'

/**
 * ONE WITH NOTHING ('nothing', utils/unlocks): the first player who, at once, has
 * - an L-Point balance of 0 (±0.000001; server/utils/loosterBalance),
 * - an empty wantlist,
 * - no open trade (two-player trades, paper ones included, and cross trades they take part in;
 *   an offer in the chat is no trade until it is accepted),
 * after they opened at least one Looster (dated in the league; not one its witness declined) and
 * completed at least one trade with another player (closed in the league, not a demo one).
 * Checked for the signed-in player whenever their balance is worked out (server/api/l-points:
 * every page change, after trade and Looster missives); the rest only while the balance is 0.
 */

const ZERO = 0.000001

// Once a grant was tried (granted, or someone owns it already), nothing more to watch.
let settled = false
// One check per player at a time.
const checking = new Set<string>()

/** One player's balance, just worked out. Never throws. */
export function noteNothingLeft(player: { name: string, nameKey: string }, balance: number) {
  if (settled || Math.abs(balance) > ZERO || checking.has(player.nameKey)) return
  checking.add(player.nameKey)
  hasNothing(player.nameKey)
    .then(async (nothing) => {
      if (!nothing || settled) return
      settled = true
      await grantUnlock('nothing', player)
    })
    .catch((error) => {
      settled = false
      console.error('[unlocks] ONE WITH NOTHING check failed', error)
    })
    .finally(() => checking.delete(player.nameKey))
}

async function hasNothing(nameKey: string) {
  const [wantlist, openTrade, openCross] = await Promise.all([
    Wantlist.findOne({ playerNameKey: nameKey }).select('cards').lean(),
    Trade.exists({ status: 'open', $or: [{ requesterKey: nameKey }, { ownerKey: nameKey }] }),
    CrossTrade.exists({ status: 'open', 'participants.nameKey': nameKey }),
  ])
  if (wantlist?.cards?.length || openTrade || openCross) return false
  const scope = await loadLeagueGameScope()
  const [player, trades] = await Promise.all([
    Player.findOne({ nameKey }).select('purchases.type purchases.date purchases.witness.status').lean(),
    Trade.find({ status: 'closed', outcome: 'completed', demo: { $ne: true }, $or: [{ requesterKey: nameKey }, { ownerKey: nameKey }] })
      .select('closedAt').lean(),
  ])
  const looster = (player?.purchases ?? []).some(purchase => purchase.type === 'looster'
    && purchase.witness?.status !== 'declined' && isInLeagueScope(purchase.date, scope))
  return looster && trades.some(trade => isInLeagueScope(trade.closedAt, scope))
}
