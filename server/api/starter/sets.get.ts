import { connectToDatabase } from '../../utils/mongoose'
import { getPlayerSession } from '../../utils/playerAuth'
import { loadStarterSettings, starterSetViews } from '../../utils/starterDisplay'
import type { StarterSetView } from '~/utils/starterSets'

/** The booster displays players may start with, with cover art, for the carousel. */
export default defineEventHandler(async (event): Promise<{ sets: StarterSetView[] }> => {
  if (!getPlayerSession(event)) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  await connectToDatabase()
  const { sets } = await loadStarterSettings()
  return { sets: await starterSetViews(sets) }
})
