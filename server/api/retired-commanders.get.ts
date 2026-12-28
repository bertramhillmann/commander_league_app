import { connectToDatabase } from '../utils/mongoose'
import { Decklist } from '../models/Decklist'

export default defineEventHandler(async () => {
  await connectToDatabase()
  return await Decklist.find({ retired: true }).select('playerName commanderName -_id').lean()
})
