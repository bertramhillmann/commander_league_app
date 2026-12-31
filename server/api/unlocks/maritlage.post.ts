import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { breakIce } from '../../utils/maritlage'

/** THE FORGOTTEN GOD: every ice marker on the dashboard broken (server/utils/maritlage). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { unlocked: await breakIce(await unlockPlayerOf(session)) }
})
