import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { befriendTom } from '../../utils/tom'
import { unlockPlayerOf } from '../../utils/unlocks'

/**
 * The player accepted Tom's friend request in the chat (utils/tom). Only tonight's host can:
 * 410 when he has moved on (a new day, or he has a friend already).
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (!(await befriendTom(await unlockPlayerOf(session)))) {
    throw createError({ statusCode: 410, statusMessage: 'Tom has moved on.' })
  }
  return { ok: true }
})
