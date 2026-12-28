import { connectToDatabase } from '../../utils/mongoose'
import { Game } from '../../models/Game'
import { getPlayerSession, isAdminUser } from '../../utils/playerAuth'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const session = getPlayerSession(event)

  if (!session || !isAdminUser(config.admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const gameId = getRouterParam(event, 'gameId')
  if (!gameId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing game id' })
  }

  await connectToDatabase()
  const result = await Game.deleteOne({ gameId })

  if (!result.deletedCount) {
    throw createError({ statusCode: 404, statusMessage: 'Game not found' })
  }

  return { ok: true, gameId }
})
