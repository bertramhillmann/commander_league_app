import { connectToDatabase } from '../../utils/mongoose'
import { Settings } from '../../models/Settings'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'
import { getStartedSeasonCount } from '~/utils/shopOptions'
import { MIMIC_SEASON } from '~/utils/mimic'

/**
 * YOU SHOULD'VE CHECKED FOR TRAPS (utils/mimic): the shop opened Mimic's chest and the trap went
 * off. Only once Season 2 has started, when the shop has it.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  await connectToDatabase()
  const settingsDoc = await Settings.findOne({ key: 'league' }).lean()
  if (getStartedSeasonCount(settingsDoc) < MIMIC_SEASON) return { unlocked: false }
  return { unlocked: await grantUnlock('mimic', await unlockPlayerOf(session)) }
})
