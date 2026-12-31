import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { claimDataUnlock } from '../../utils/dataUnlock'
import { unlockPlayerOf } from '../../utils/unlocks'

/** The player touched one of the "At the Table" cards on /statistics (server/utils/dataUnlock). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { ok: true, unlocked: await claimDataUnlock(await unlockPlayerOf(session)) }
})
