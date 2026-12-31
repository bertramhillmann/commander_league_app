import { connectToDatabase } from '../utils/mongoose'
import { isAdminUser, noStore, requirePlayerSession } from '../utils/playerAuth'
import { listTasks } from '../utils/tasks'
import { notePeon } from '../utils/peon'

/** What the signed-in player still has to do, and for admins the open admin work ("@tasks" in a chat). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  await connectToDatabase()
  const admin = isAdminUser(useRuntimeConfig(event).admins, session.user)
  const groups = await listTasks(session.user, admin)
  // "@tasks" with more than 10 of your own: ARBEIT, ARBEIT (server/utils/peon), not for admins.
  if (!admin && getQuery(event).command === 'tasks') notePeon(session, groups)
  return { groups }
})
