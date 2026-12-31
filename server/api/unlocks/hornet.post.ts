import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { claimHornet } from '../../utils/hornet'

/** HORNET QUEEN: the swarm reached its size (server/utils/hornet). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { unlocked: await claimHornet(await unlockPlayerOf(session)) }
})
