import { connectToDatabase } from '../../../../../utils/mongoose'
import { Player } from '../../../../../models/Player'
import { getPlayerSession } from '../../../../../utils/playerAuth'
import { flattenPlayerPurchases } from '../../../../../utils/purchases'
import { requestShopReturn } from '../../../../../utils/shopReturns'
import { formatPlayerName } from '~/utils/playerNames'

/** A player asks to return one of their own purchases. An admin confirms or denies it (admin page "Returns"). */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const playerName = formatPlayerName(decodeURIComponent(getRouterParam(event, 'playerName') ?? ''))
  const purchaseId = (getRouterParam(event, 'purchaseId') ?? '').trim()
  if (!playerName || !purchaseId) {
    throw createError({ statusCode: 400, statusMessage: 'playerName and purchaseId are required' })
  }
  if (formatPlayerName(session.user).toLowerCase() !== playerName.toLowerCase()) {
    throw createError({ statusCode: 403, statusMessage: 'You can only return your own purchases' })
  }

  await connectToDatabase()
  const request = await requestShopReturn(playerName, purchaseId)
  const player = await Player.findOne({ name: playerName }).select('name purchases').lean()
  return { ok: true, request, purchases: flattenPlayerPurchases(playerName, player?.purchases ?? []) }
})
