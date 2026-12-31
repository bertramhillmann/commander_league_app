import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { offerElves } from '../../utils/elves'

/** LLANOWAR ELVES: whether the second green symbol may show (server/utils/elves). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { free: await offerElves(await unlockPlayerOf(session)) }
})
