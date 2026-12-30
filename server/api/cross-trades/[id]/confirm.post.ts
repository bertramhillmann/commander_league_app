import { connectToDatabase } from '../../../utils/mongoose'
import { CrossTrade } from '../../../models/CrossTrade'
import {
  formatCrossTrade,
  loadCrossTradeForParticipant,
  loadCrossTradePlayers,
  notifyCrossTrade,
  settleCrossTradeNow,
} from '../../../utils/crossTrades'
import { TradeTransferError } from '../../../utils/tradeTransfer'
import { checkCrossTrade } from '~/utils/crossTrades'

// Confirms (or withdraws the confirmation of) a cross trade. Its cards and L-Points never
// change once proposed, so there is no revision to confirm. Once everyone confirmed, it
// completes: the cards change hands and it splits into ordinary trades.
export default defineEventHandler(async (event) => {
  const body = await readBody<{ confirmed?: unknown }>(event)
  const confirmed = body?.confirmed !== false

  await connectToDatabase()
  const { trade, me } = await loadCrossTradeForParticipant(event)
  if (trade.status !== 'open') throw createError({ statusCode: 409, statusMessage: 'This cross trade is closed' })

  const setConfirmed = (value: boolean, kind?: 'confirmed' | 'unconfirmed') => CrossTrade.findOneAndUpdate(
    { _id: trade._id, status: 'open', 'participants.nameKey': me.nameKey },
    {
      $set: {
        'participants.$.confirmed': value,
        ...(kind ? { lastEvent: { kind, actor: me.name, actorKey: me.nameKey } } : {}),
      },
    },
    { new: true },
  ).lean()

  if (!confirmed) {
    const updated = await setConfirmed(false, 'unconfirmed')
    if (!updated) throw createError({ statusCode: 409, statusMessage: 'This cross trade is closed' })
    void notifyCrossTrade(updated, 'unconfirmed', me)
    return { crossTrade: formatCrossTrade(updated), completed: false }
  }

  // Cards may have gone into a deck, to another trade or off a wantlist since it was proposed.
  const transfers = trade.transfers.map((transfer) => ({ from: transfer.fromKey, to: transfer.toKey, card: { name: transfer.card.name, valueCents: null } }))
  const problem = checkCrossTrade(await loadCrossTradePlayers(), trade.createdByKey, transfers, { points: false })
  if (problem) {
    throw createError({ statusCode: 409, statusMessage: `${problem}: this cross trade cannot complete any more. Call it off and run @resolve-wants again.` })
  }

  const updated = await setConfirmed(true, 'confirmed')
  if (!updated) throw createError({ statusCode: 409, statusMessage: 'This cross trade is closed' })
  if (updated.participants.some((participant) => !participant.confirmed)) {
    void notifyCrossTrade(updated, 'confirmed', me)
    return { crossTrade: formatCrossTrade(updated), completed: false }
  }

  try {
    const settled = await settleCrossTradeNow(updated._id, me)
    if (settled) {
      void notifyCrossTrade(settled, 'completed', me)
      return { crossTrade: formatCrossTrade(settled), completed: true }
    }
  } catch (error) {
    if (!(error instanceof TradeTransferError)) throw error
    // Nothing moved. Take this confirmation back so it can be looked at again.
    await setConfirmed(false)
    throw createError({ statusCode: 409, statusMessage: error.message })
  }
  const final = await CrossTrade.findById(updated._id).lean()
  return { crossTrade: formatCrossTrade(final!), completed: final?.status === 'closed' && final.outcome === 'completed' }
})
