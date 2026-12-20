import { connectToDatabase } from '../utils/mongoose'
import { getPlayerSession } from '../utils/playerAuth'
import { loadWantlistCards } from '../utils/wantlist'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/** The names on the signed-in player's wantlist, so every cardpool can mark them. */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  await connectToDatabase()
  const cards = await loadWantlistCards(normalizeDeckIdentityKey(session.user))
  return { cards: cards.map((card) => card.name) }
})
