import { connectToDatabase } from '../../../utils/mongoose'
import { loadTradeForParticipant, tradeDeckImpact } from '../../../utils/trades'

// The signed-in player's cards in this trade that would leave their decks once
// it completes, with the decks holding them. The trade dialog warns about these.
export default defineEventHandler(async (event) => {
  await connectToDatabase()
  const { trade, role } = await loadTradeForParticipant(event)
  if (trade.status !== 'open') return { cards: [] }
  return { cards: await tradeDeckImpact(trade, role) }
})
