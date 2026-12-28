import { connectToDatabase } from '../../../../../utils/mongoose'
import { getPlayerSession, isAdminUser } from '../../../../../utils/playerAuth'
import { decideLoosterWitness } from '../../../../../utils/loosterWitness'
import { formatPlayerName } from '~/utils/playerNames'

/**
 * The witness of a pending Looster confirms it (its cards join the buyer's cardpool) or
 * declines it (it waits for an admin then). Admins can confirm any pending Looster but their own.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const playerName = formatPlayerName(decodeURIComponent(getRouterParam(event, 'playerName') ?? ''))
  const purchaseId = (getRouterParam(event, 'purchaseId') ?? '').trim()
  if (!playerName || !purchaseId) {
    throw createError({ statusCode: 400, statusMessage: 'playerName and purchaseId are required' })
  }
  const body = await readBody<{ action?: string }>(event).catch(() => null)
  const action = body?.action === 'decline' ? 'decline' : body?.action === 'confirm' ? 'confirm' : null
  if (!action) throw createError({ statusCode: 400, statusMessage: 'Confirm or decline the Looster' })

  await connectToDatabase()
  const purchases = await decideLoosterWitness({
    playerName,
    purchaseId,
    actor: session.user,
    admin: isAdminUser(useRuntimeConfig().admins, session.user),
    action,
  })
  return { ok: true, playerName, purchases }
})
