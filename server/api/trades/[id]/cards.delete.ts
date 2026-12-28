import { connectToDatabase } from '../../../utils/mongoose'
import { Trade } from '../../../models/Trade'
import { formatTrade, loadTradeForParticipant, requireOpenTrade, tradeEvent } from '../../../utils/trades'
import { cardNameKey } from '~/utils/cardpool'

// Takes a card out of a trade (?side=requested|offered&name=…). Either player
// may; both confirmations reset, like for any change of the cards.
export default defineEventHandler(async (event) => {
  const { side, name } = getQuery(event)
  const field = side === 'offered' ? 'offeredCards' : side === 'requested' ? 'requestedCards' : null
  const cardName = typeof name === 'string' ? name.trim() : ''
  if (!field || !cardName) {
    throw createError({ statusCode: 400, statusMessage: 'side and name are required' })
  }

  await connectToDatabase()
  const { trade, me } = await loadTradeForParticipant(event)
  requireOpenTrade(trade)

  const card = (trade[field] ?? []).find((entry: { name: string }) => cardNameKey(entry.name) === cardNameKey(cardName))
  if (!card) return { trade: formatTrade(trade) }

  const updated = await Trade.findOneAndUpdate(
    { _id: trade._id, status: 'open' },
    {
      $pull: { [field]: { name: card.name } },
      $set: { requesterConfirmed: false, ownerConfirmed: false, lastEvent: tradeEvent('card-removed', me, card.name) },
      $inc: { revision: 1 },
    },
    { new: true },
  ).lean()
  if (!updated) requireOpenTrade({ status: 'closed' })

  return { trade: formatTrade(updated!) }
})
