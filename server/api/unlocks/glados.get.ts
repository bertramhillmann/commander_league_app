import { Unlock } from '../../models/Unlock'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'

/** THERE IS NO CAKE: whether the cake is still there to find (composables/unlocks/useCake asks only on a hit). */
export default defineEventHandler(async (event) => {
  noStore(event)
  requirePlayerSession(event)
  await connectToDatabase()
  return { free: !(await Unlock.exists({ key: 'glados', ownerKey: { $ne: null } })) }
})
