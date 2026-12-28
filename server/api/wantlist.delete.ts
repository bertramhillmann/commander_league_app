import { connectToDatabase } from '../utils/mongoose'
import { Wantlist } from '../models/Wantlist'
import { getPlayerSession } from '../utils/playerAuth'
import { loadWantlistCards } from '../utils/wantlist'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { cardNameKey } from '~/utils/cardpool'

/** Takes a card off the signed-in player's wantlist (?name=…). */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const { name } = getQuery(event)
  const cardName = typeof name === 'string' ? name.trim() : ''
  if (!cardName) throw createError({ statusCode: 400, statusMessage: 'name is required' })

  await connectToDatabase()
  const playerNameKey = normalizeDeckIdentityKey(session.user)
  await Wantlist.updateOne({ playerNameKey }, { $pull: { cards: { nameKey: cardNameKey(cardName) } } })
  const cards = await loadWantlistCards(playerNameKey)
  return { cards: cards.map((card) => card.name) }
})
