import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { offerVlad } from '../../utils/vlad'

/** LET THE RIGHT ONE IN: whether Vlad may write now (server/utils/vlad). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { free: await offerVlad(await unlockPlayerOf(session)) }
})
