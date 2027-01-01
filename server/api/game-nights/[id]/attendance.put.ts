import { GameNight } from '../../../models/GameNight'
import { assertActivePlayer, formatGameNight, gameNightIdParam, readGameNightTime, tellProposer } from '../../../utils/gameNights'
import { requirePlayerSession } from '../../../utils/playerAuth'
import { noteGameNightJoined } from '../../../utils/hivemind'
import { leagueToday } from '~/utils/timeZone'

// A player registers for a game night, or changes the time from which they can come: { from: 'HH:MM' }.
export default defineEventHandler(async (event) => {
  const session = requirePlayerSession(event)
  const id = gameNightIdParam(event)
  const body = await readBody<{ from?: unknown }>(event).catch(() => null)
  const from = readGameNightTime(body?.from)

  await assertActivePlayer(session)
  const night = await GameNight.findById(id).select('date').lean()
  if (!night) throw createError({ statusCode: 404, statusMessage: 'Game night not found' })
  if (night.date < leagueToday()) throw createError({ statusCode: 409, statusMessage: 'This game night is over' })

  // Changing the time keeps the place in the list (and joinedAt, which decides the missive).
  const changed = await GameNight.findOneAndUpdate(
    { _id: id, 'attendees.nameKey': session.userKey },
    { $set: { 'attendees.$.from': from } },
    { new: true },
  ).lean()
  const updated = changed ?? await GameNight.findOneAndUpdate(
    { _id: id, 'attendees.nameKey': { $ne: session.userKey } },
    { $push: { attendees: { name: session.user, nameKey: session.userKey, from, joinedAt: new Date() } } },
    { new: true },
  ).lean()
  if (!updated) throw createError({ statusCode: 409, statusMessage: 'Could not register, please try again' })
  if (!changed) await tellProposer(updated, session.user, session.userKey)
  // Two players besides the proposer: HIVEMIND (server/utils/hivemind).
  if (!changed) noteGameNightJoined(updated)
  return formatGameNight(updated)
})
