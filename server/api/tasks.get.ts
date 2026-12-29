import { connectToDatabase } from '../utils/mongoose'
import { isAdminUser, noStore, requirePlayerSession } from '../utils/playerAuth'
import { listTasks } from '../utils/tasks'

/** What the signed-in player still has to do, and for admins the open admin work ("@tasks" in a chat). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  await connectToDatabase()
  return { groups: await listTasks(session.user, isAdminUser(useRuntimeConfig(event).admins, session.user)) }
})
