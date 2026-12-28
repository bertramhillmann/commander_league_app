import { connectToDatabase } from '../../../utils/mongoose'
import { Trade } from '../../../models/Trade'
import {
  formatTrade,
  loadTradeForParticipant,
  pointsField,
  requireOpenTrade,
  settleTrade,
  tradeDeckImpact,
  tradeEvent,
} from '../../../utils/trades'
import { TradeTransferError } from '../../../utils/tradeTransfer'
import { assertOwnLoosterPoints } from '../../../utils/loosterBalance'

// Confirms (or withdraws the confirmation of) a trade, for the cards and
// L-Points as of `revision`. Once both players confirmed, they change hands.
export default defineEventHandler(async (event) => {
  const body = await readBody<{ confirmed?: unknown, revision?: unknown, acceptDeckRemoval?: unknown }>(event)
  const confirmed = body?.confirmed !== false
  const revision = Number(body?.revision)

  await connectToDatabase()
  const { trade, role, me } = await loadTradeForParticipant(event)
  requireOpenTrade(trade)

  const field = role === 'requester' ? 'requesterConfirmed' : 'ownerConfirmed'
  if (!confirmed) {
    const updated = await Trade.findOneAndUpdate(
      { _id: trade._id, status: 'open' },
      { $set: { [field]: false, lastEvent: tradeEvent('unconfirmed', me) } },
      { new: true },
    ).lean()
    if (!updated) requireOpenTrade({ status: 'closed' })
    return { trade: formatTrade(updated!), completed: false }
  }

  if (!(trade.requestedCards?.length || trade.offeredCards?.length || trade.requestedPoints || trade.offeredPoints)) {
    throw createError({ statusCode: 400, statusMessage: 'There is nothing in this trade' })
  }
  if (!Number.isFinite(revision) || revision !== (trade.revision ?? 0)) {
    throw createError({ statusCode: 409, statusMessage: 'This trade changed. Have another look, then confirm.' })
  }
  // The L-Points may have been spent since they were put in.
  await assertOwnLoosterPoints(me.nameKey, trade[pointsField(role)] ?? 0)
  // Giving away the last copy of a card a deck plays takes it out of that deck:
  // the player has to agree to that first (the dialog asks).
  if (body?.acceptDeckRemoval !== true) {
    const impact = await tradeDeckImpact(trade, role)
    if (impact.length) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Some of your cards in this trade are in your decks. Confirm that they may be removed.',
        data: { deckImpact: impact },
      })
    }
  }

  const updated = await Trade.findOneAndUpdate(
    { _id: trade._id, status: 'open', revision: trade.revision ?? 0 },
    { $set: { [field]: true, lastEvent: tradeEvent('confirmed', me) } },
    { new: true },
  ).lean()
  if (!updated) {
    throw createError({ statusCode: 409, statusMessage: 'The trade changed meanwhile. Have another look, then confirm.' })
  }
  if (!updated.requesterConfirmed || !updated.ownerConfirmed) {
    return { trade: formatTrade(updated), completed: false }
  }

  try {
    await settleTrade(updated._id, me)
  } catch (error) {
    if (!(error instanceof TradeTransferError)) throw error
    // Nothing moved. Take this confirmation back so the trade can be fixed first.
    await Trade.updateOne({ _id: updated._id, status: 'open' }, { $set: { [field]: false } })
    throw createError({ statusCode: 409, statusMessage: error.message })
  }

  const final = await Trade.findById(updated._id).lean()
  return { trade: formatTrade(final!), completed: final?.status === 'closed' }
})
