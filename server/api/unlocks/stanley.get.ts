import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { offerStanley } from '../../utils/stanley'

/** THE STANLEY PARABLE: whether the Narrator may begin (server/utils/stanley). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { free: await offerStanley(await unlockPlayerOf(session)) }
})
