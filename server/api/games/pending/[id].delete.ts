import { connectToDatabase } from '../../../utils/mongoose'
import { withdrawPendingGame } from '../../../utils/pendingGames'
import { requirePlayerSession } from '../../../utils/playerAuth'

/** The player who entered a waiting paper game takes it back. */
export default defineEventHandler(async (event) => {
  const session = requirePlayerSession(event)
  await connectToDatabase()
  await withdrawPendingGame(getRouterParam(event, 'id') ?? '', session.user)
  return { ok: true }
})
