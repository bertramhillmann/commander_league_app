import { connectToDatabase } from '../../../utils/mongoose'
import { listPendingGames } from '../../../utils/pendingGames'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'

/** Paper games waiting for an admin's approval, for everyone signed in. */
export default defineEventHandler(async (event) => {
  requirePlayerSession(event)
  noStore(event)
  await connectToDatabase()
  return listPendingGames()
})
