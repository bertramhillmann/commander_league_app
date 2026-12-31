import { PushDevice } from '../../../models/PushDevice'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'
import { readPushToken } from '../../../utils/push'
import { notePushAllowed } from '../../../utils/navi'

/** Registers the phone this request comes from. A phone belongs to the player who signed in on it last. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const token = await readPushToken(event)
  await PushDevice.updateOne(
    { token },
    { $set: { playerKey: session.userKey, sessionHash: session.tokenHash, updatedAt: new Date() } },
    { upsert: true },
  )
  // The same app under a new token: the old one is not used any more.
  await PushDevice.deleteMany({ sessionHash: session.tokenHash, token: { $ne: token } })
  // Push allowed on this phone (LISTEN!: server/utils/navi).
  notePushAllowed(session)
  return { ok: true }
})
