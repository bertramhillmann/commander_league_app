import { connectToDatabase } from '../../../utils/mongoose'
import { approvePendingGame, declinePendingGame } from '../../../utils/pendingGames'
import { requireAdminSession } from '../../../utils/playerAuth'

/** An admin approves a waiting paper game (it becomes a league game) or declines it. */
export default defineEventHandler(async (event) => {
  const session = requireAdminSession(event)
  const id = getRouterParam(event, 'id') ?? ''
  const { action } = (await readBody<{ action?: unknown }>(event)) ?? {}
  if (action !== 'approve' && action !== 'decline') {
    throw createError({ statusCode: 400, statusMessage: 'Approve or decline the game.' })
  }

  await connectToDatabase()
  if (action === 'approve') return { ok: true, gameId: await approvePendingGame(id, session.user) }
  await declinePendingGame(id, session.user)
  return { ok: true }
})
