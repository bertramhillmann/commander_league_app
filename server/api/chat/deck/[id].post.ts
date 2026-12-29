import { openDeckShare } from '../../../utils/deckShares'
import { connectToDatabase } from '../../../utils/mongoose'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'

/** The one look at a deck shared in the chat, for the player it was shared with. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  await connectToDatabase()
  return { deck: await openDeckShare(getRouterParam(event, 'id') ?? '', session.userKey) }
})
