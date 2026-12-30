import { connectToDatabase } from '../../utils/mongoose'
import { getPlayerSession } from '../../utils/playerAuth'
import { loadWantableCards } from '../../utils/wantlist'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { WantableCards } from '~/utils/wantlist'

/** The names of every card the signed-in player can put on their wantlist, to suggest them. */
export default defineEventHandler(async (event): Promise<WantableCards> => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  await connectToDatabase()
  return loadWantableCards(normalizeDeckIdentityKey(session.user))
})
