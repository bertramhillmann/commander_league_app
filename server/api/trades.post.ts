import { connectToDatabase } from '../utils/mongoose'
import { Player } from '../models/Player'
import { Trade } from '../models/Trade'
import { getPlayerSession } from '../utils/playerAuth'
import { buildPlayerLookup, ensurePlayerExists } from '../utils/playerData'
import { loadCardpoolWithDecks } from '../utils/decklists'
import { describeCards, formatTrade, isUnannounced, tradeEvent } from '../utils/trades'
import { cardNameKey, isTradableCard, untradableReason } from '~/utils/cardpool'

const MAX_CARDS_PER_REQUEST = 100

// Asks another player for cards from their cardpool: cardName, or several at
// once as cardNames. Two players share one open trade: whoever opened it,
// either of them can add the other's cards. Adding cards resets both confirmations.
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const body = await readBody<{ owner?: unknown, cardName?: unknown, cardNames?: unknown }>(event)
  const ownerName = typeof body?.owner === 'string' ? body.owner.trim() : ''
  const rawNames: unknown[] = Array.isArray(body?.cardNames) ? body.cardNames : [body?.cardName]
  // Each card once, by its name key.
  const askedNames = [...new Map(rawNames
    .filter((name): name is string => typeof name === 'string' && name.trim().length > 0 && name.length <= 200)
    .map((name) => [cardNameKey(name), name.trim()] as const)).values()]
  if (!ownerName || askedNames.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'owner and cardName are required' })
  }
  if (askedNames.length > MAX_CARDS_PER_REQUEST) {
    throw createError({ statusCode: 400, statusMessage: `Ask for at most ${MAX_CARDS_PER_REQUEST} cards at once` })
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
  // agree, the trade takes it out of their decks. Basic lands are free for everyone,
  // and a few cards (The Prismatic Piper) stay with their player.
  const tradable = askedNames.filter(isTradableCard)
  if (tradable.length === 0) {
    throw createError({ statusCode: 400, statusMessage: untradableReason(askedNames[0]!) })
  }
  const { copies } = await loadCardpoolWithDecks(holder.nameKey)
  const owned = new Map(copies.filter((entry) => !entry.unlimited).map((entry) => [cardNameKey(entry.name), entry]))
  const cards = tradable
    .map((name) => owned.get(cardNameKey(name)))
    .filter((card): card is NonNullable<typeof card> => Boolean(card))
    .map((card) => ({ name: card.name, ...(card.printing ? { printing: card.printing } : {}) }))
  if (cards.length === 0) {
    throw createError({ statusCode: 404, statusMessage: `${holder.name} does not own ${tradable.length === 1 ? 'this card' : 'these cards'}` })
  }
  /** Asked for, but not tradable: basic lands, untradable cards and cards the holder does not own. */
  const skipped = askedNames.filter((name) => !isTradableCard(name) || !owned.has(cardNameKey(name)))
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
      requestedCards: cards,
      offeredCards: [],
      revision: 1,
      lastEvent: tradeEvent('created', actor, describeCards(cards.map((card) => card.name))),
    })
    return { ok: true, alreadyRequested: false, added: cards.map((card) => card.name), skipped, trade: formatTrade(trade.toObject()) }
  }

  // The holder's cards go to me: requestedCards if I opened the trade, offeredCards if they did.
  // Into a trade opened empty that they never heard of, it is news to them as a new request.
  const kind = isUnannounced(existing) ? 'created' : 'card-added'
  const field = existing.requesterKey === me.nameKey ? 'requestedCards' : 'offeredCards'
  const present = new Set((existing[field] ?? []).map((card: { name: string }) => cardNameKey(card.name)))
  const fresh = cards.filter((card) => !present.has(cardNameKey(card.name)))
  if (fresh.length === 0) {
    return { ok: true, alreadyRequested: true, added: [], skipped, trade: formatTrade(existing) }
  }

  const trade = await Trade.findOneAndUpdate(
    { _id: existing._id, status: 'open', [`${field}.name`]: { $nin: fresh.map((card) => card.name) } },
    {
      $push: { [field]: { $each: fresh } },
      $set: {
        requesterConfirmed: false,
        ownerConfirmed: false,
        lastEvent: tradeEvent(kind, actor, describeCards(fresh.map((card) => card.name))),
      },
      $inc: { revision: 1 },
    },
    { new: true },
  ).lean()

  if (!trade) {
    // Added meanwhile (or the trade closed).
    const current = await Trade.findById(existing._id).lean()
    return { ok: true, alreadyRequested: true, added: [], skipped, trade: formatTrade(current ?? existing) }
  }
  return { ok: true, alreadyRequested: false, added: fresh.map((card) => card.name), skipped, trade: formatTrade(trade) }
})
