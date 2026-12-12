import { connectToDatabase } from '../utils/mongoose'
import { Settings } from '../models/Settings'
import { toPublicSettings } from '../utils/leagueSettingsDocument'

export default defineEventHandler(async () => {
  await connectToDatabase()

  const doc = await Settings.findOne({ key: 'league' }).lean()

  return {
    settings: doc ? toPublicSettings(doc) : null,
  }
})
