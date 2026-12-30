import { GameNight } from '../models/GameNight'
import { formatGameNight } from '../utils/gameNights'
import { connectToDatabase } from '../utils/mongoose'
import { requirePlayerSession } from '../utils/playerAuth'
import { GAME_NIGHT_KEEP_DAYS } from '~/utils/gameNights'
import { leagueToday, shiftDay } from '~/utils/timeZone'

// The game nights players proposed (pages/dates.vue): those to come and those of the last days.
export default defineEventHandler(async (event) => {
  requirePlayerSession(event)
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  await connectToDatabase()
  const since = shiftDay(leagueToday(), -GAME_NIGHT_KEEP_DAYS)
  const nights = await GameNight.find({ date: { $gte: since } }).sort({ date: 1, createdAt: 1 }).lean()
  return nights.map(formatGameNight)
})
