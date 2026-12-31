import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { offerHornet } from '../../utils/hornet'

/** HORNET QUEEN: whether the first hornet may fly (server/utils/hornet). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  return { free: await offerHornet(await unlockPlayerOf(session)) }
})
