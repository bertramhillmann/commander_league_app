import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { offerImposter } from '../../utils/ditto'

/** THE IMPOSTER: whether the copy may show on the dashboard's podium (server/utils/ditto). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { free: await offerImposter(await unlockPlayerOf(session)) }
})
