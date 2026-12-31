import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { unmaskImposter } from '../../utils/ditto'

/** THE IMPOSTER: the copy on the podium was clicked (server/utils/ditto). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { unlocked: await unmaskImposter(await unlockPlayerOf(session)) }
})
