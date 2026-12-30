import { connectToDatabase } from '../utils/mongoose'
import { Wantlist } from '../models/Wantlist'
import { getPlayerSession } from '../utils/playerAuth'
import { ensurePlayerExists } from '../utils/playerData'
import { findWantableCard, loadWantlistCards } from '../utils/wantlist'
import { cardNameKey, untradableReason } from '~/utils/cardpool'
import { MAX_WANTLIST_CARDS, type WantlistAdded } from '~/utils/wantlist'

/**
 * Puts a card on the signed-in player's wantlist ({ cardName }): one from another player's
 * cardpool, or of a set a player opened several Loosters of (see findWantableCard).
 */
export default defineEventHandler(async (event): Promise<WantlistAdded> => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const body = await readBody<{ cardName?: unknown }>(event).catch(() => null)
  const asked = typeof body?.cardName === 'string' ? body.cardName.trim() : ''
  if (!asked || asked.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'cardName is required' })
  }
  const untradable = untradableReason(asked)
  if (untradable) throw createError({ statusCode: 400, statusMessage: untradable })

  await connectToDatabase()
  const me = await ensurePlayerExists(session.user)

  // Only cards someone else has, or may well open soon: a wantlist is for cards to trade for.
  const { name: cardName, set } = await findWantableCard(asked, me.nameKey)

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
  return { cards: cards.map((card) => card.name), card: cardName, added: added.modifiedCount > 0, ...(set ? { set } : {}) }
})
