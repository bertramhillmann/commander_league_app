import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { offerIce } from '../../utils/maritlage'

/** THE FORGOTTEN GOD: whether the ice may show on the dashboard (server/utils/maritlage). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { free: await offerIce(await unlockPlayerOf(session)) }
})
