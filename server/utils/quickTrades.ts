import mongoose from 'mongoose'
import { QuickTrade, QUICK_TRADE_LIFETIME_S, type IQuickTrade } from '../models/QuickTrade'
import { Trade } from '../models/Trade'
import { noteTradeCompleted } from './tradeUnlocks'
import { loadCardpoolWithDecks } from './decklists'
import { loadEarnedLoosterPoints } from './loosterBalance'
import { publishToPlayer } from './realtime'
import { settleReadyTrade } from './trades'
import { cardNameKey, isTradableCard, untradableReason, type TradeCard } from '~/utils/cardpool'
import type { QuickTradeStatus } from '~/utils/quickTrade'

// Quick trades: offered in the chat ("@trade: [card] vs. [card] [1000]") and completed as
// soon as the other player confirms. The terms never change, so the offer counts as its
// writer's confirmation.

export type StoredQuickTrade = IQuickTrade & { _id: mongoose.Types.ObjectId }

/** The front face of a double-faced card, which is how players write it. */
const frontKey = (name: string) => cardNameKey(name.split(' // ')[0] ?? name)

/**
 * The cards named, as this player has them in their cardpool. Unlike a request in the trades,
 * nothing is left out quietly: every card has to be there, with enough copies.
 */
export async function resolveQuickTradeCards(player: { name: string, nameKey: string }, names: string[], isMe: boolean) {
  if (!names.length) return []
  const untradable = names.find((name) => !isTradableCard(name))
  if (untradable) throw createError({ statusCode: 400, statusMessage: untradableReason(untradable) })

  const { copies } = await loadCardpoolWithDecks(player.nameKey)
  const owned = copies.filter((card) => !card.unlimited && card.quantity > 0 && isTradableCard(card.name))
  const taken = new Map<string, number>()
  return names.map((name): TradeCard => {
    const card = owned.find((entry) => cardNameKey(entry.name) === cardNameKey(name))
      ?? owned.find((entry) => frontKey(entry.name) === cardNameKey(name))
    if (!card) {
      throw createError({ statusCode: 404, statusMessage: `${isMe ? 'You do' : `${player.name} does`} not own ${name}` })
    }
    const key = cardNameKey(card.name)
    const count = (taken.get(key) ?? 0) + 1
    taken.set(key, count)
    if (count > card.quantity) {
      throw createError({ statusCode: 409, statusMessage: `${isMe ? 'You only have' : `${player.name} only has`} ${card.quantity}× ${card.name}` })
    }
    // Foil only when every copy the player has is foil (else the non-foil copy moves first).
    return { name: card.name, ...(card.printing ? { printing: card.printing } : {}), ...(card.foil >= card.quantity ? { foil: true } : {}) }
  })
}

/** Still open and not too old: the database removes expired offers only about once a minute. */
export function quickTradeStatus(offer: Pick<IQuickTrade, 'status' | 'createdAt'>): QuickTradeStatus {
  const expired = Date.now() - new Date(offer.createdAt).getTime() > QUICK_TRADE_LIFETIME_S * 1000
  return offer.status === 'open' && expired ? 'expired' : offer.status
}

/** Both players' chats show what became of the offer. */
export function announceQuickTrade(offer: StoredQuickTrade, status: QuickTradeStatus, tradeId?: string) {
  const event = {
    version: 1 as const,
    type: 'chat.trade' as const,
    data: { id: offer._id.toString(), from: offer.fromKey, to: offer.toKey, status, ...(tradeId ? { tradeId } : {}) },
  }
  publishToPlayer(offer.fromKey, event)
  publishToPlayer(offer.toKey, event)
}

/**
 * Accepts an offer: in one transaction, takes it, creates the trade with both players'
 * confirmations and completes it. If anything fails (a card or L-Points are gone, see
 * TradeTransferError), nothing happened and the offer stays open. Null when it was not open any more.
 */
export async function acceptQuickTrade(offer: StoredQuickTrade) {
  const earned = offer.offeredPoints || offer.requestedPoints ? await loadEarnedLoosterPoints() : new Map<string, number>()
  const session = await mongoose.startSession()
  try {
    // Who got a card off their wantlist (DEMONIC TUTOR, server/utils/tradeUnlocks).
    const wanted: Array<{ name: string, nameKey: string, onlyPoints?: boolean }> = []
    const trade = await session.withTransaction(async () => {
      wanted.length = 0
      const tradeId = new mongoose.Types.ObjectId()
      const claimed = await QuickTrade.updateOne(
        { _id: offer._id, status: 'open' },
        { $set: { status: 'accepted', tradeId: tradeId.toString() } },
        { session },
      )
      if (claimed.modifiedCount !== 1) return null
      // Without a lastEvent: the missive is about the trade being completed, not about it being opened.
      await Trade.create([{
        _id: tradeId,
        requester: offer.from,
        requesterKey: offer.fromKey,
        owner: offer.to,
        ownerKey: offer.toKey,
        offeredCards: offer.offeredCards,
        requestedCards: offer.requestedCards,
        offeredPoints: offer.offeredPoints,
        requestedPoints: offer.requestedPoints,
        requesterConfirmed: true,
        ownerConfirmed: true,
        revision: 1,
      }], { session })
      await settleReadyTrade(tradeId, { name: offer.to, nameKey: offer.toKey }, earned, session, wanted)
      return await Trade.findById(tradeId).session(session).lean()
    })
    if (trade) noteTradeCompleted([{ name: offer.from, nameKey: offer.fromKey }, { name: offer.to, nameKey: offer.toKey }], wanted, { name: offer.from, nameKey: offer.fromKey })
    return trade
  } finally {
    await session.endSession()
  }
}
