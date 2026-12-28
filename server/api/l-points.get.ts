import { connectToDatabase } from '../utils/mongoose'
import { getPlayerSession } from '../utils/playerAuth'
import { loadEarnedLoosterPoints, loosterPointBalance } from '../utils/loosterBalance'

// The signed-in player's L-Point balance: what they can still spend or put into a trade.
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  await connectToDatabase()
  return { balance: await loosterPointBalance(session.userKey, await loadEarnedLoosterPoints()) }
})
