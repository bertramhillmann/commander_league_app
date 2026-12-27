import { PushDevice } from '../../../models/PushDevice'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'

/** Turns push notifications off on the phone this request comes from. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  await PushDevice.deleteMany({ sessionHash: session.tokenHash })
  return { ok: true }
})
