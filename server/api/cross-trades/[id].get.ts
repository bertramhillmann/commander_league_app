import { connectToDatabase } from '../../utils/mongoose'
import { formatCrossTrade, loadCrossTradeForParticipant } from '../../utils/crossTrades'

// One cross trade, for its players.
export default defineEventHandler(async (event) => {
  await connectToDatabase()
  const { trade } = await loadCrossTradeForParticipant(event)
  return { crossTrade: formatCrossTrade(trade) }
})
