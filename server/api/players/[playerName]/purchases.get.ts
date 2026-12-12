import { connectToDatabase } from '../../../utils/mongoose'
import { Player } from '../../../models/Player'
import { buildPlayerLookup } from '../../../utils/playerData'
import { getPlayerSession } from '../../../utils/playerAuth'
import { flattenPlayerPurchases } from '../../../utils/purchases'

// One player's shop history, newest first. Same visibility as /api/purchases:
// any signed-in player can read it.
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const rawName = getRouterParam(event, 'playerName') ?? ''
  if (!rawName.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'playerName is required' })
  }

  await connectToDatabase()

  const { formattedName, query } = buildPlayerLookup(decodeURIComponent(rawName))
  const player = await Player.findOne(query).select('name purchases').lean()
  if (!player) return { purchases: [] }

  const purchases = flattenPlayerPurchases(player.name ?? formattedName, player.purchases ?? [])
    .sort((a, b) => {
      const dateDiff = (b.date ?? '').localeCompare(a.date ?? '')
      if (dateDiff !== 0) return dateDiff
      return (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
    })

  return { purchases }
})
