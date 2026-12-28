import { connectToDatabase } from '../../../utils/mongoose'
import { Trade } from '../../../models/Trade'
import { formatTrade, loadTradeForParticipant, requireOpenTrade, tradeEvent } from '../../../utils/trades'
import { TRADE_COMMENT_MAX_LENGTH } from '~/utils/cardpool'

// Adds a comment. "[Card Name]" in the text becomes a card link in the client.
export default defineEventHandler(async (event) => {
  const body = await readBody<{ text?: unknown }>(event)
  const text = typeof body?.text === 'string' ? body.text.replace(/\r\n/g, '\n').trim() : ''
  if (!text) {
    throw createError({ statusCode: 400, statusMessage: 'The comment is empty' })
  }
  if (text.length > TRADE_COMMENT_MAX_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: `Comments can have up to ${TRADE_COMMENT_MAX_LENGTH} characters` })
  }

  await connectToDatabase()
  const { trade, me } = await loadTradeForParticipant(event)
  requireOpenTrade(trade)

  const updated = await Trade.findOneAndUpdate(
    { _id: trade._id, status: 'open' },
    {
      $push: { comments: { author: me.name, authorKey: me.nameKey, text, createdAt: new Date() } },
      $set: { lastEvent: tradeEvent('comment', me, text) },
    },
    { new: true },
  ).lean()
  if (!updated) requireOpenTrade({ status: 'closed' })

  return { trade: formatTrade(updated!) }
})
