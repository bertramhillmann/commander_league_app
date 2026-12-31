import { connectToDatabase } from '../../utils/mongoose'
import { Trade } from '../../models/Trade'
import { getPlayerSession } from '../../utils/playerAuth'
import { findPlayerPair } from '../../utils/playerData'
import { loadCardpoolWithDecks } from '../../utils/decklists'
import { describeCards, formatTrade, isUnannounced, tradeEvent } from '../../utils/trades'
import { grantUnlock } from '../../utils/unlocks'
import { cardNameKey, isTradableCard, untradableReason } from '~/utils/cardpool'

const MAX_CARDS_PER_OFFER = 100

// AN OFFER YOU CAN'T REFUSE ('offer'): the first trade opened with "Offer to …" on a card in the
// player's own cardpool (components/players/CardpoolPanel sends `from: 'cardpool'`; offers from
// someone's wantlist do not count, nor cards added to a trade already open). Once handed out
// (here or before this process started), nothing more to do.
let offerSettled = false
function noteOfferOpened(player: { name: string, nameKey: string }) {
  if (offerSettled) return
  offerSettled = true
  grantUnlock('offer', player).catch((error) => {
    offerSettled = false
    console.error('[unlocks] Could not hand out offer', error)
  })
}

/**
 * Offers own cards to another player ({ to, cardNames }), e.g. from their
 * wantlist. Like a request, it goes into the one open trade the two share, or
 * opens one; adding cards resets both confirmations.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const body = await readBody<{ to?: unknown, cardNames?: unknown, from?: unknown }>(event).catch(() => null)
  const toName = typeof body?.to === 'string' ? body.to.trim() : ''
  const rawNames: unknown[] = Array.isArray(body?.cardNames) ? body.cardNames : []
  const offeredNames = [...new Map(rawNames
    .filter((name): name is string => typeof name === 'string' && name.trim().length > 0 && name.length <= 200)
    .map((name) => [cardNameKey(name), name.trim()] as const)).values()]
  if (!toName || offeredNames.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'to and cardNames are required' })
  }
  if (offeredNames.length > MAX_CARDS_PER_OFFER) {
    throw createError({ statusCode: 400, statusMessage: `Offer at most ${MAX_CARDS_PER_OFFER} cards at once` })
  }

  await connectToDatabase()
  const { me, other: receiver } = await findPlayerPair(session.user, toName)

  // Only cards I own; basic lands are free for everyone and never traded, nor are
  // the few cards that stay with their player (The Prismatic Piper).
  const tradable = offeredNames.filter(isTradableCard)
  if (tradable.length === 0) {
    throw createError({ statusCode: 400, statusMessage: untradableReason(offeredNames[0]!) })
  }
  const { copies } = await loadCardpoolWithDecks(me.nameKey)
  const owned = new Map(copies.filter((card) => !card.unlimited && card.quantity > 0 && isTradableCard(card.name)).map((card) => [cardNameKey(card.name), card]))
  const cards = tradable
    .map((name) => owned.get(cardNameKey(name)))
    .filter((card): card is NonNullable<typeof card> => Boolean(card))
    // Foil only when every copy I have is foil (else the non-foil copy moves first).
    .map((card) => ({ name: card.name, ...(card.printing ? { printing: card.printing } : {}), ...(card.quantity > 0 && card.foil >= card.quantity ? { foil: true } : {}) }))
  if (cards.length === 0) {
    throw createError({ statusCode: 404, statusMessage: `You do not own ${tradable.length === 1 ? 'this card' : 'these cards'}` })
  }
  const skipped = offeredNames.filter((name) => !owned.has(cardNameKey(name)))
  const actor = { name: me.name, nameKey: me.nameKey }

  const existing = await Trade.findOne({
    status: 'open',
    $or: [
      { requesterKey: me.nameKey, ownerKey: receiver.nameKey },
      { requesterKey: receiver.nameKey, ownerKey: me.nameKey },
    ],
  }).sort({ updatedAt: -1 }).lean()

  if (!existing) {
    const trade = await Trade.create({
      requester: me.name,
      requesterKey: me.nameKey,
      owner: receiver.name,
      ownerKey: receiver.nameKey,
      requestedCards: [],
      offeredCards: cards,
      revision: 1,
      lastEvent: tradeEvent('offered', actor, describeCards(cards.map((card) => card.name))),
    })
    if (body?.from === 'cardpool') noteOfferOpened(actor)
    return { ok: true, created: true, added: cards.map((card) => card.name), skipped, trade: formatTrade(trade.toObject()) }
  }

  // My cards go to them: offeredCards if I opened the trade, requestedCards if they did.
  // Into a trade opened empty that they never heard of, it is news to them as a new offer.
  const kind = isUnannounced(existing) ? 'offered' : 'card-offered'
  const field = existing.requesterKey === me.nameKey ? 'offeredCards' : 'requestedCards'
  const present = new Set((existing[field] ?? []).map((card: { name: string }) => cardNameKey(card.name)))
  const fresh = cards.filter((card) => !present.has(cardNameKey(card.name)))
  if (fresh.length === 0) {
    return { ok: true, created: false, added: [], skipped, trade: formatTrade(existing) }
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
    const current = await Trade.findById(existing._id).lean()
    return { ok: true, created: false, added: [], skipped, trade: formatTrade(current ?? existing) }
  }
  return { ok: true, created: false, added: fresh.map((card) => card.name), skipped, trade: formatTrade(trade) }
})
