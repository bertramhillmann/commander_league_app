import { GameNight } from '../../models/GameNight'
import { gameNightIdParam, withdrawGameNightReminders } from '../../utils/gameNights'
import { connectToDatabase } from '../../utils/mongoose'
import { isAdminUser, requirePlayerSession } from '../../utils/playerAuth'

// Takes a game night off the timeline: its proposer cancels it, or an admin removes it.
export default defineEventHandler(async (event) => {
  const session = requirePlayerSession(event)
  const id = gameNightIdParam(event)
  await connectToDatabase()
  const night = await GameNight.findById(id).select('authorKey').lean()
  if (!night) throw createError({ statusCode: 404, statusMessage: 'Game night not found' })
  if (night.authorKey !== session.userKey && !isAdminUser(useRuntimeConfig(event).admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Only its proposer or an admin can remove a game night' })
  }
  await GameNight.deleteOne({ _id: id })
  await withdrawGameNightReminders(id)
  return { ok: true }
})
