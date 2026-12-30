import { connectToDatabase } from '../../utils/mongoose'
import { getPlayerSession } from '../../utils/playerAuth'
import { loosterSetValues } from '../../utils/loosterValues'

/** The average pull value of each set's Loosters, once a set was opened often enough (see loosterSetValues). */
export default defineEventHandler(async (event) => {
  if (!getPlayerSession(event)) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  await connectToDatabase()
  return { sets: await loosterSetValues() }
})
