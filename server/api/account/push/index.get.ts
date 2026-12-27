import { Player } from '../../../models/Player'
import { isPushConfigured } from '../../../utils/firebase'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'
import { resolvePushPreferences } from '~/utils/missives'

/** Which missives the signed-in player allows as push notifications. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const player = await Player.findOne({ nameKey: session.userKey }).select('pushPreferences').lean()
  return { configured: isPushConfigured(), preferences: resolvePushPreferences(player?.pushPreferences) }
})
