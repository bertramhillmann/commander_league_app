import { connectToDatabase } from '../../../../../utils/mongoose'
import { getPlayerSession } from '../../../../../utils/playerAuth'
import { withdrawShopReturn } from '../../../../../utils/shopReturns'
import { formatPlayerName } from '~/utils/playerNames'

/** A player withdraws their return request while no admin has decided it. */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const playerName = formatPlayerName(decodeURIComponent(getRouterParam(event, 'playerName') ?? ''))
  const purchaseId = (getRouterParam(event, 'purchaseId') ?? '').trim()
  if (!playerName || !purchaseId) {
    throw createError({ statusCode: 400, statusMessage: 'playerName and purchaseId are required' })
  }
  if (formatPlayerName(session.user).toLowerCase() !== playerName.toLowerCase()) {
    throw createError({ statusCode: 403, statusMessage: 'You can only withdraw your own returns' })
  }

  await connectToDatabase()
  await withdrawShopReturn(playerName, purchaseId)
  return { ok: true }
})
