import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { claimStanley } from '../../utils/stanley'

/** THE STANLEY PARABLE: the yellow line was followed to its end (server/utils/stanley). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { unlocked: await claimStanley(await unlockPlayerOf(session)) }
})
