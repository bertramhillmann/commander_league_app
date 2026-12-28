import { connectToDatabase } from '../../utils/mongoose'
import { Game } from '../../models/Game'
import { getPlayerSession, isAdminUser } from '../../utils/playerAuth'

/** League years that have games, newest first: the choices for demonstration mode. */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const session = getPlayerSession(event)

  if (!session || !isAdminUser(config.admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  await connectToDatabase()
  const counts = await Game.aggregate<{ _id: number; games: number }>([
    { $match: { league: { $type: 'number' } } },
    { $group: { _id: '$league', games: { $sum: 1 } } },
    { $sort: { _id: -1 } },
  ])

  return counts.map((entry) => ({ year: entry._id, games: entry.games }))
})
