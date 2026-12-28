import { Player } from '../../../models/Player'
import { isPushConfigured } from '../../../utils/firebase'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'
import { browserPushKey } from '../../../utils/webPush'
import { resolvePushPreferences } from '~/utils/missives'

/** What the signed-in player allows as push notifications, and the key browsers subscribe with. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const player = await Player.findOne({ nameKey: session.userKey }).select('pushPreferences').lean()
  return {
    configured: isPushConfigured(),
    browserKey: await browserPushKey(),
    preferences: resolvePushPreferences(player?.pushPreferences),
  }
})
