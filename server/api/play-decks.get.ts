import { getPlayerSession } from '../utils/playerAuth'
import { listPlayDecks } from '../utils/playDecks'

export default defineEventHandler(async event => {
  if (!getPlayerSession(event)) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  setHeader(event, 'Cache-Control', 'private, no-store')
  return listPlayDecks()
})
