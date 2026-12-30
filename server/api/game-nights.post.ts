import { GameNight } from '../models/GameNight'
import { assertActivePlayer, formatGameNight, readGameNightTime, readGameNightTitle } from '../utils/gameNights'
import { requirePlayerSession } from '../utils/playerAuth'
import { gameNightDayProblem } from '~/utils/gameNights'

// A player proposes a game night: { title, date: 'YYYY-MM-DD', from: 'HH:MM' }. They are its first attendee.
export default defineEventHandler(async (event) => {
  const session = requirePlayerSession(event)
  const body = await readBody<{ title?: unknown, date?: unknown, from?: unknown }>(event).catch(() => null)
  const title = readGameNightTitle(body?.title)
  const dayProblem = gameNightDayProblem(body?.date)
  if (dayProblem) throw createError({ statusCode: 400, statusMessage: dayProblem })
  const from = readGameNightTime(body?.from)

  await assertActivePlayer(session)
  const night = await GameNight.create({
    title,
    date: body!.date as string,
    author: session.user,
    authorKey: session.userKey,
    attendees: [{ name: session.user, nameKey: session.userKey, from, joinedAt: new Date() }],
  })
  return formatGameNight(night.toObject())
})
