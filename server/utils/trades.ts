import mongoose, { type ClientSession } from 'mongoose'
import type { H3Event } from 'h3'
import { Cardpool } from '../models/Cardpool'
import { Decklist } from '../models/Decklist'
import { Trade, type ITrade, type TradeEvent, type TradeEventKind } from '../models/Trade'
import { getPlayerSession } from './playerAuth'
import { normalizeStoredCards } from './cardpoolCards'
import { formatCardpoolDeck } from './decklists'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { CardpoolCardRecord, TradeCard, TradeRecord } from '~/utils/cardpool'
import { deckRemovalImpact, planTradeTransfer, TradeTransferError, type TradeSideState } from './tradeTransfer'

type StoredTrade = Partial<ITrade> & {
  _id: { toString(): string }
  requester: string
  owner: string
}

const isoDate = (value?: Date) => (value ? new Date(value).toISOString() : undefined)

function formatTradeCards(cards: TradeCard[] | undefined) {
  return (cards ?? []).map(({ name, printing }) => ({ name, ...(printing ? { printing } : {}) }))
}

export function formatTrade(trade: StoredTrade): TradeRecord {
  const status = trade.status === 'closed' ? 'closed' : 'open'
  return {
    id: trade._id.toString(),
    requester: trade.requester,
    owner: trade.owner,
    requestedCards: formatTradeCards(trade.requestedCards),
    offeredCards: formatTradeCards(trade.offeredCards),
    status,
    ...(trade.outcome ? { outcome: trade.outcome } : {}),
    ...(trade.closedBy ? { closedBy: trade.closedBy } : {}),
    ...(trade.closedAt ? { closedAt: isoDate(trade.closedAt) } : {}),
    requesterConfirmed: status === 'open' ? Boolean(trade.requesterConfirmed) : trade.outcome === 'completed',
    ownerConfirmed: status === 'open' ? Boolean(trade.ownerConfirmed) : trade.outcome === 'completed',
    revision: trade.revision ?? 0,
    comments: (trade.comments ?? []).map((comment) => ({
      id: comment._id.toString(),
      author: comment.author,
      text: comment.text,
      createdAt: isoDate(comment.createdAt),
    })),
    ...(trade.demo ? { demo: true } : {}),
    createdAt: isoDate(trade.createdAt),
    updatedAt: isoDate(trade.updatedAt),
  }
}

export function tradeEvent(kind: TradeEventKind, actor: { name: string, nameKey: string }, detail?: string): TradeEvent {
  return { kind, actor: actor.name, actorKey: actor.nameKey, ...(detail ? { detail: detail.slice(0, 160) } : {}) }
}

export type TradeRole = 'requester' | 'owner'

/**
 * The trade named in the route, for one of its two players (anyone else gets a
 * 404, so trade ids reveal nothing). Also says which side the player is on.
 */
export async function loadTradeForParticipant(event: H3Event) {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  const id = getRouterParam(event, 'id') ?? ''
  if (!mongoose.isValidObjectId(id)) {
    throw createError({ statusCode: 404, statusMessage: 'Trade not found' })
  }
  const trade = await Trade.findById(id).lean()
  const key = normalizeDeckIdentityKey(session.user)
  const role: TradeRole | null = trade?.requesterKey === key ? 'requester' : trade?.ownerKey === key ? 'owner' : null
  if (!trade || !role) {
    throw createError({ statusCode: 404, statusMessage: 'Trade not found' })
  }
  const me = role === 'requester'
    ? { name: trade.requester, nameKey: trade.requesterKey }
    : { name: trade.owner, nameKey: trade.ownerKey }
  return { trade, role, me }
}

export function requireOpenTrade(trade: { status?: string }) {
  if (trade.status !== 'open') {
    throw createError({ statusCode: 409, statusMessage: 'This trade is closed' })
  }
}

// ── Settling: moving the cards ───────────────────────────────────────────────

async function loadSide(name: string, nameKey: string, session: ClientSession | null) {
  const [pool, decks] = await Promise.all([
    Cardpool.findOne({ playerNameKey: nameKey }).select('cards revision').session(session).lean(),
    Decklist.find({ playerNameKey: nameKey })
      .select('commanderName commanderNameKey cards groups commander name')
      .session(session)
      .lean(),
  ])
  const state: TradeSideState = {
    name,
    cards: normalizeStoredCards(pool?.cards),
    decks: decks.map((deck) => {
      const formatted = formatCardpoolDeck(deck)
      return {
        _id: deck._id,
        commanderName: formatted.commanderName,
        commander: formatted.commander ?? '',
        name: formatted.name ?? '',
        cards: formatted.cards.map((card) => ({ name: card.name, group: card.group, quantity: card.quantity ?? 1, ...(card.combo ? { combo: card.combo } : {}) })),
      }
    }),
  }
  return { pool, state }
}

/**
 * The cards `role` gives away in this trade that would leave their decks
 * (see deckRemovalImpact). Only ever shown to that player: it names their decks.
 */
export async function tradeDeckImpact(
  trade: { requester: string, requesterKey: string, owner: string, ownerKey: string, requestedCards?: TradeCard[], offeredCards?: TradeCard[] },
  role: TradeRole,
) {
  const giver = role === 'requester'
    ? { name: trade.requester, nameKey: trade.requesterKey, cards: trade.offeredCards ?? [] }
    : { name: trade.owner, nameKey: trade.ownerKey, cards: trade.requestedCards ?? [] }
  if (!giver.cards.length) return []
  const { state } = await loadSide(giver.name, giver.nameKey, null)
  return deckRemovalImpact(state, giver.cards)
}

async function savePool(
  player: { name: string, nameKey: string },
  pool: { _id: unknown, revision?: number } | null,
  cards: CardpoolCardRecord[],
  session: ClientSession,
) {
  if (!pool) {
    await Cardpool.create([{ playerName: player.name, playerNameKey: player.nameKey, cards, revision: 1 }], { session })
    return
  }
  const result = await Cardpool.updateOne(
    { _id: pool._id, revision: pool.revision ?? null },
    { $set: { cards }, $inc: { revision: 1 } },
    { session },
  )
  if (result.matchedCount !== 1) throw new TradeTransferError('A cardpool changed meanwhile, please confirm again')
}

/**
 * Completes a trade both players confirmed: in one transaction, closes it and
 * moves the cards. Returns false when it was not (or no longer) ready, e.g.
 * because the other confirmation settled it first.
 */
export async function settleTrade(tradeId: unknown, actor: { name: string, nameKey: string }) {
  const session = await mongoose.startSession()
  try {
    let settled = false
    await session.withTransaction(async () => {
      settled = false
      const trade = await Trade.findOneAndUpdate(
        { _id: tradeId, status: 'open', requesterConfirmed: true, ownerConfirmed: true },
        {
          $set: {
            status: 'closed',
            outcome: 'completed',
            closedAt: new Date(),
            lastEvent: tradeEvent('completed', actor),
          },
        },
        { new: true, session },
      ).lean()
      if (!trade) return

      const requester = { name: trade.requester, nameKey: trade.requesterKey }
      const owner = { name: trade.owner, nameKey: trade.ownerKey }
      const [requesterSide, ownerSide] = await Promise.all([
        loadSide(requester.name, requester.nameKey, session),
        loadSide(owner.name, owner.nameKey, session),
      ])
      const { changedDecks } = planTradeTransfer(requesterSide.state, ownerSide.state, {
        requestedCards: trade.requestedCards ?? [],
        offeredCards: trade.offeredCards ?? [],
      })

      await savePool(requester, requesterSide.pool, requesterSide.state.cards, session)
      await savePool(owner, ownerSide.pool, ownerSide.state.cards, session)
      for (const deck of changedDecks) {
        await Decklist.updateOne({ _id: deck._id }, { $set: { cards: deck.cards, commander: deck.commander } }, { session })
      }
      settled = true
    })
    return settled
  } finally {
    await session.endSession()
  }
}
