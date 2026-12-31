import { isInLeagueScope, loadLeagueGameScope } from './leagueGames'
import { grantUnlock } from './unlocks'

/**
 * DENIED (unlock 'counterspell'): the first player to call off a trade in which both players had
 * cards (offered and requested cards, as the trade stood when it was cancelled), in the league's
 * time; demo trades don't count. Called from server/api/trades/[id]/cancel.post.ts after the trade
 * closed. Never throws.
 */
let settled = false

export function noteTradeCancelled(
  trade: { offeredCards?: readonly unknown[], requestedCards?: readonly unknown[], demo?: boolean },
  by: { name: string, nameKey: string },
) {
  if (settled || trade.demo || !trade.offeredCards?.length || !trade.requestedCards?.length) return
  void (async () => {
    if (!isInLeagueScope(new Date(), await loadLeagueGameScope())) return
    if (await grantUnlock('counterspell', by)) settled = true
  })().catch(error => console.error('[unlocks] Could not hand out counterspell', error))
}
