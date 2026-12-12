import { connectToDatabase } from '../utils/mongoose'
import { Player } from '../models/Player'
import { Trade } from '../models/Trade'
import { getPlayerSession } from '../utils/playerAuth'
import { buildPlayerLookup, ensurePlayerExists } from '../utils/playerData'
import { loadCardpoolWithDecks } from '../utils/decklists'
import { formatTrade, tradeEvent } from '../utils/trades'
import { cardNameKey, isFreeBasicLand } from '~/utils/cardpool'

// Asks another player for a card from their cardpool. Two players share one
// open trade: whoever opened it, either of them can add the other's cards.
// Adding a card resets both confirmations.
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const body = await readBody<{ owner?: unknown, cardName?: unknown }>(event)
  const ownerName = typeof body?.owner === 'string' ? body.owner.trim() : ''
  const cardName = typeof body?.cardName === 'string' ? body.cardName.trim() : ''
  if (!ownerName || !cardName || cardName.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'owner and cardName are required' })
  }

  await connectToDatabase()

  const ownerLookup = buildPlayerLookup(ownerName)
  const holder = await Player.findOne(ownerLookup.query).select('name nameKey').lean()
  if (!holder?.nameKey) {
    throw createError({ statusCode: 404, statusMessage: 'Player not found' })
  }
  const me = await ensurePlayerExists(session.user)
  if (me.nameKey === holder.nameKey) {
    throw createError({ statusCode: 400, statusMessage: 'You cannot trade with yourself' })
  }

  // Any card the holder owns can be asked for, also one a deck plays: if they
  // agree, the trade takes it out of their decks. Basic lands are free for everyone.
  if (isFreeBasicLand(cardName)) {
    throw createError({ statusCode: 400, statusMessage: 'Basic lands are free for every player and cannot be traded' })
  }
  const { copies } = await loadCardpoolWithDecks(holder.nameKey)
  const card = copies.find((entry) => !entry.unlimited && cardNameKey(entry.name) === cardNameKey(cardName))
  if (!card) {
    throw createError({ statusCode: 404, statusMessage: `${holder.name} does not own this card` })
  }
  const tradeCard = { name: card.name, ...(card.printing ? { printing: card.printing } : {}) }
  const actor = { name: me.name, nameKey: me.nameKey }

  const existing = await Trade.findOne({
    status: 'open',
    $or: [
      { requesterKey: me.nameKey, ownerKey: holder.nameKey },
      { requesterKey: holder.nameKey, ownerKey: me.nameKey },
    ],
  }).sort({ updatedAt: -1 }).lean()

  if (!existing) {
    const trade = await Trade.create({
      requester: me.name,
      requesterKey: me.nameKey,
      owner: holder.name,
      ownerKey: holder.nameKey,
      requestedCards: [tradeCard],
      offeredCards: [],
      revision: 1,
      lastEvent: tradeEvent('created', actor, card.name),
    })
    return { ok: true, alreadyRequested: false, trade: formatTrade(trade.toObject()) }
  }

  // The holder's cards go to me: requestedCards if I opened the trade, offeredCards if they did.
  const field = existing.requesterKey === me.nameKey ? 'requestedCards' : 'offeredCards'
  const trade = await Trade.findOneAndUpdate(
    { _id: existing._id, status: 'open', [`${field}.name`]: { $ne: card.name } },
    {
      $push: { [field]: tradeCard },
      $set: { requesterConfirmed: false, ownerConfirmed: false, lastEvent: tradeEvent('card-added', actor, card.name) },
      $inc: { revision: 1 },
    },
    { new: true },
  ).lean()

  if (!trade) {
    // Already in there (or the trade closed meanwhile).
    const current = await Trade.findById(existing._id).lean()
    return { ok: true, alreadyRequested: true, trade: formatTrade(current ?? existing) }
  }
  return { ok: true, alreadyRequested: false, trade: formatTrade(trade) }
})
