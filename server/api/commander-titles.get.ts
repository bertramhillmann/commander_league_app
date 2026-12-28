import { connectToDatabase } from '../utils/mongoose'
import { Decklist } from '../models/Decklist'

export default defineEventHandler(async () => {
  await connectToDatabase()

  return await Decklist.find({ selectedTitle: { $exists: true, $nin: ['', null] } })
    .select('playerName playerNameKey commanderName commanderNameKey selectedTitle -_id')
    .lean()
})
