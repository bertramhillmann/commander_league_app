import { Settings } from '../models/Settings'
import { connectToDatabase } from '../utils/mongoose'
import { noStore, requirePlayerSession } from '../utils/playerAuth'
import type { DiscordSettings } from '~/utils/discord'

/** The league's Discord server. Signed-in players only: the link can be an invite. */
export default defineEventHandler(async (event): Promise<DiscordSettings> => {
  noStore(event)
  requirePlayerSession(event)

  await connectToDatabase()
  const stored = await Settings.findOne({ key: 'league' }).select('discord').lean()
  return { url: stored?.discord?.url ?? '' }
})
