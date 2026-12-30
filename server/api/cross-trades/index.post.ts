import { connectToDatabase } from '../../utils/mongoose'
import { getPlayerSession } from '../../utils/playerAuth'
import { CrossTrade } from '../../models/CrossTrade'
import { formatCrossTrade, loadCrossTradePlayers, notifyCrossTrade, resolveTransfers } from '../../utils/crossTrades'
import { checkCrossTrade, crossTradeOrder, settleCrossTrade } from '~/utils/crossTrades'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

// Proposes a planned cross trade (see plan.post) to all its players. The cards are checked
// again and the L-Points worked out anew, from today's cardpools, wantlists and prices.
// The player proposing it confirms it by doing so.
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  const body = await readBody<{ transfers?: unknown }>(event)
  await connectToDatabase()

  const key = normalizeDeckIdentityKey(session.user)
  const players = await loadCrossTradePlayers()
  const me = players.find((player) => player.key === key)
  if (!me) throw createError({ statusCode: 403, statusMessage: 'Only active players can trade' })
  const transfers = resolveTransfers(players, body?.transfers)
  const problem = checkCrossTrade(players, key, transfers)
  if (problem) throw createError({ statusCode: 409, statusMessage: `${problem}. Run @resolve-wants again.` })

  const keys = crossTradeOrder(key, transfers)
  const signature = (list: Array<{ fromKey: string, toKey: string, card: { name: string } }>) =>
    list.map((transfer) => `${transfer.fromKey}>${transfer.toKey}:${transfer.card.name}`).sort().join('|')
  const stored = transfers.map((transfer) => ({ fromKey: transfer.from, toKey: transfer.to, card: transfer.card }))
  const open = await CrossTrade.find({ createdByKey: key, status: 'open' }).select('transfers').lean()
  if (open.some((trade) => signature(trade.transfers) === signature(stored))) {
    throw createError({ statusCode: 409, statusMessage: 'You already proposed this cross trade' })
  }

  const { pairs, seller } = settleCrossTrade(keys, transfers)
  const name = (playerKey: string) => players.find((player) => player.key === playerKey)!.name
  const trade = await CrossTrade.create({
    createdBy: me.name,
    createdByKey: key,
    participants: keys.map((playerKey) => ({ name: name(playerKey), nameKey: playerKey, confirmed: playerKey === key })),
    transfers: stored,
    pairs: pairs.map((pair) => ({ aKey: pair.a, bKey: pair.b, aGives: pair.aGives, bGives: pair.bGives, aPays: pair.aPays, bPays: pair.bPays })),
    ...(seller ? { sellerKey: seller } : {}),
    lastEvent: { kind: 'created', actor: me.name, actorKey: key },
  })
  const record = trade.toObject()
  void notifyCrossTrade(record, 'created', { name: me.name, nameKey: key })
  return { crossTrade: formatCrossTrade(record) }
})
