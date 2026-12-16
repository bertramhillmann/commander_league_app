import { connectToDatabase } from '../../utils/mongoose'
import { describePaperHalf, findPaperHalf } from '../../utils/paperTrades'
import { formatTrade, loadTradeForParticipant } from '../../utils/trades'

// One trade, for either of its players. For an open one, also the cards one of them handed
// the other in person that day: they join this trade when it completes (see joinPaperHalf).
export default defineEventHandler(async (event) => {
  await connectToDatabase()
  const { trade } = await loadTradeForParticipant(event)
  const half = trade.status === 'open' ? await findPaperHalf(trade) : null
  return { trade: formatTrade(trade), paperHalf: half ? describePaperHalf(half) : null }
})
