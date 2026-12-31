import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { claimElves } from '../../utils/elves'

/** LLANOWAR ELVES: the second green symbol was clicked (server/utils/elves). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { unlocked: await claimElves(await unlockPlayerOf(session)) }
})
