import { connectToDatabase } from '../utils/mongoose'
import { Cardpool } from '../models/Cardpool'
import { Wantlist } from '../models/Wantlist'
import { getPlayerSession } from '../utils/playerAuth'
import { ensurePlayerExists } from '../utils/playerData'
import { loadWantlistCards } from '../utils/wantlist'
import { cardNameKey, isFreeBasicLand } from '~/utils/cardpool'
import { MAX_WANTLIST_CARDS } from '~/utils/wantlist'

/** Puts a card from another player's cardpool on the signed-in player's wantlist ({ cardName }). */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const body = await readBody<{ cardName?: unknown }>(event).catch(() => null)
  const cardName = typeof body?.cardName === 'string' ? body.cardName.trim() : ''
  if (!cardName || cardName.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'cardName is required' })
  }
  if (isFreeBasicLand(cardName)) {
    throw createError({ statusCode: 400, statusMessage: 'Basic lands are free for every player' })
  }

  await connectToDatabase()
  const me = await ensurePlayerExists(session.user)

  // Only cards someone else has: a wantlist is for cards to trade for. The raw
  // collection, since older pools still hold plain names the schema would not cast.
  const elsewhere = await Cardpool.collection.countDocuments({
    playerNameKey: { $ne: me.nameKey },
    $or: [{ 'cards.name': cardName }, { cards: cardName }],
  }, { limit: 1 })
  if (!elsewhere) {
    throw createError({ statusCode: 404, statusMessage: 'No other player owns this card' })
  }

  const nameKey = cardNameKey(cardName)
  await Wantlist.updateOne(
    { playerNameKey: me.nameKey },
    { $setOnInsert: { playerName: me.name, playerNameKey: me.nameKey, cards: [] } },
    { upsert: true },
  )
  const added = await Wantlist.updateOne(
    {
      playerNameKey: me.nameKey,
      'cards.nameKey': { $ne: nameKey },
      [`cards.${MAX_WANTLIST_CARDS - 1}`]: { $exists: false },
    },
    { $push: { cards: { name: cardName, nameKey, addedAt: new Date() } } },
  )

  const cards = await loadWantlistCards(me.nameKey)
  if (!added.modifiedCount && !cards.some((card) => card.nameKey === nameKey)) {
    throw createError({ statusCode: 409, statusMessage: `Your wantlist is full (${MAX_WANTLIST_CARDS} cards)` })
  }
  return { cards: cards.map((card) => card.name) }
})
