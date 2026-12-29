import { connectToDatabase } from '../../../../utils/mongoose'
import { noStore, requireAdminSession } from '../../../../utils/playerAuth'
import { playerDecisions, playerSummary } from '../../../../utils/playerReview'

/** What is open about one player, for admins ("@player" in a chat); ?decide=1: what they can decide now ("@approve"). */
export default defineEventHandler(async (event) => {
  noStore(event)
  requireAdminSession(event)
  const name = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  await connectToDatabase()
  return { groups: await (getQuery(event).decide ? playerDecisions(name) : playerSummary(name)) }
})
