import { connectToDatabase } from '../utils/mongoose'
import { Settings } from '../models/Settings'
import { toPublicSettings } from '../utils/leagueSettingsDocument'
import { withPlayerLoosterCost } from '../utils/loosterCost'

export default defineEventHandler(async () => {
  await connectToDatabase()

  const doc = await Settings.findOne({ key: 'league' }).lean()

  return {
    // An automatic Looster price follows the number of players.
    settings: await withPlayerLoosterCost(doc ? toPublicSettings(doc) : null),
  }
})
