import { connectToDatabase } from '../../utils/mongoose'
import { isAdminUser, noStore, requirePlayerSession } from '../../utils/playerAuth'
import { pendingLoostersFor } from '../../utils/loosterWitness'

/**
 * Loosters waiting to be confirmed that the signed-in player can act on: those they are
 * the witness of (the red mark on "Shop"), and for admins every other pending one.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  await connectToDatabase()
  const admin = isAdminUser(useRuntimeConfig().admins, session.user)
  return { purchases: await pendingLoostersFor(session.user, admin) }
})
