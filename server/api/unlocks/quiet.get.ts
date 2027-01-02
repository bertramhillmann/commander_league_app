import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { offerQuiet } from '../../utils/quiet'

/** THE QUIET PLACE: whose chat opens now, if anybody's (server/utils/quiet). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { partner: await offerQuiet(await unlockPlayerOf(session)) }
})
