import { PushBrowser } from '../../../models/PushBrowser'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'

/** Turns notifications off in the browser this request comes from. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  await PushBrowser.deleteMany({ sessionHash: session.tokenHash })
  return { ok: true }
})
