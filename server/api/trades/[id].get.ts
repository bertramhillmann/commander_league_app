import { connectToDatabase } from '../../utils/mongoose'
import { formatTrade, loadTradeForParticipant } from '../../utils/trades'

// One trade, for either of its players.
export default defineEventHandler(async (event) => {
  await connectToDatabase()
  const { trade } = await loadTradeForParticipant(event)
  return { trade: formatTrade(trade) }
})
