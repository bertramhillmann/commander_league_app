import { connectToDatabase } from '../../utils/mongoose'
import { getPlayerSession, noStore } from '../../utils/playerAuth'
import { ensurePlayerExists } from '../../utils/playerData'
import { countInitialCopies, loadStarterSettings, starterStatus } from '../../utils/starterDisplay'
import type { StarterStatus } from '~/utils/starterSets'

/**
 * The signed-in player's starting display: whether the league is being started
 * (they see only their starting display until it is complete), the display they
 * chose and how many of its boosters they added.
 */
export default defineEventHandler(async (event): Promise<StarterStatus> => {
  noStore(event)
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  await connectToDatabase()
  const [player, settings] = await Promise.all([ensurePlayerExists(session.user), loadStarterSettings()])
  return starterStatus(player, settings, await countInitialCopies(player.nameKey))
})
