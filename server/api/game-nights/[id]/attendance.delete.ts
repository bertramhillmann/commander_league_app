import { GameNight } from '../../../models/GameNight'
import { formatGameNight, gameNightIdParam, withdrawGameNightReminders } from '../../../utils/gameNights'
import { connectToDatabase } from '../../../utils/mongoose'
import { requirePlayerSession } from '../../../utils/playerAuth'

// A player withdraws from a game night. Its proposer cancels it instead (DELETE /api/game-nights/:id).
export default defineEventHandler(async (event) => {
  const session = requirePlayerSession(event)
  const id = gameNightIdParam(event)
  await connectToDatabase()
  const night = await GameNight.findById(id).select('authorKey').lean()
  if (!night) throw createError({ statusCode: 404, statusMessage: 'Game night not found' })
  if (night.authorKey === session.userKey) {
    throw createError({ statusCode: 409, statusMessage: 'You proposed this game night: cancel it instead' })
  }
  const updated = await GameNight.findByIdAndUpdate(
    id,
    { $pull: { attendees: { nameKey: session.userKey } } },
    { new: true },
  ).lean()
  if (!updated) throw createError({ statusCode: 404, statusMessage: 'Game night not found' })
  await withdrawGameNightReminders(id, session.userKey)
  return formatGameNight(updated)
})
