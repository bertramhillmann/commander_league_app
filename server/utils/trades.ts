import mongoose, { type ClientSession } from 'mongoose'
import type { H3Event } from 'h3'
import { Cardpool } from '../models/Cardpool'
import { Decklist } from '../models/Decklist'
import { Trade, type ITrade, type TradeEvent, type TradeEventKind } from '../models/Trade'
import { noteTradeCompleted } from './tradeUnlocks'
import { getPlayerSession } from './playerAuth'
import { normalizeStoredCards } from './cardpoolCards'
import { findOneWayTradesToday, findPaperHalf, giverField, joinPaperHalf, matchPaperCards } from './paperTrades'
import { formatCardpoolDeck } from './decklists'
import { removeReceivedFromWantlist } from './wantlist'
import { loadEarnedLoosterPoints, loosterPointBalance } from './loosterBalance'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatLoosterPoints } from '~/utils/loosterPoints'
import type { CardpoolCardRecord, TradeCard, TradeRecord } from '~/utils/cardpool'
import { deckRemovalImpact, planPaperTransfer, planTradeTransfer, TradeTransferError, type DeckState, type TradeSideState } from './tradeTransfer'

type StoredTrade = Partial<ITrade> & {
  _id: { toString(): string }
  requester: string
  owner: string
}

const isoDate = (value?: Date) => (value ? new Date(value).toISOString() : undefined)

/** A trade opened empty in which nothing happened yet: its other player has not heard of it (see api/trades/empty). */
export function isUnannounced(trade: Pick<ITrade, 'silent' | 'lastEvent'>) {
  return Boolean(trade.silent && !trade.lastEvent)
}

/**
 * Query part for the trades a player sees: all of their own, but one opened empty by the
 * other player only once something happened in it.
 */
export function visibleTradesFilter(playerKey: string) {
  return {
    $or: [
      { requesterKey: playerKey },
      { ownerKey: playerKey, $or: [{ silent: { $ne: true } }, { lastEvent: { $ne: null } }] },
    ],
  }
}

function formatTradeCards(cards: TradeCard[] | undefined) {
  return (cards ?? []).map(({ name, printing, foil }) => ({ name, ...(printing ? { printing } : {}), ...(foil ? { foil: true } : {}) }))
}

export function formatTrade(trade: StoredTrade): TradeRecord {
  const status = trade.status === 'closed' ? 'closed' : 'open'
  return {
    id: trade._id.toString(),
    requester: trade.requester,
    owner: trade.owner,
    requestedCards: formatTradeCards(trade.requestedCards),
    offeredCards: formatTradeCards(trade.offeredCards),
    requestedPoints: trade.requestedPoints ?? 0,
    offeredPoints: trade.offeredPoints ?? 0,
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
    ...(trade.paper ? { paper: true } : {}),
    ...(typeof trade.requesterExchanged === 'boolean' ? { requesterExchanged: trade.requesterExchanged } : {}),
    ...(typeof trade.ownerExchanged === 'boolean' ? { ownerExchanged: trade.ownerExchanged } : {}),
    ...(isUnannounced(trade) ? { unannounced: true } : {}),
    ...(trade.demo ? { demo: true } : {}),
    createdAt: isoDate(trade.createdAt),
    updatedAt: isoDate(trade.updatedAt),
  }
}

export function tradeEvent(kind: TradeEventKind, actor: { name: string, nameKey: string }, detail?: string): TradeEvent {
  return { kind, actor: actor.name, actorKey: actor.nameKey, ...(detail ? { detail: detail.slice(0, 160) } : {}) }
}

/** "Sol Ring", or "3 cards: Sol Ring, Arcane Signet, …" for the other player's notification. */
export function describeCards(names: string[]) {
  return names.length === 1 ? names[0]! : `${names.length} cards: ${names.join(', ')}`
}

/** "500 L-Points" for the other player's notification. */
export const describePoints = (points: number) => `${formatLoosterPoints(points)} L-Points`

export type TradeRole = 'requester' | 'owner'
type TradeParty = { name: string, nameKey: string, onlyPoints?: boolean }

/** The field with the L-Points a player gives away in a trade. */
export const pointsField = (role: TradeRole) => (role === 'requester' ? 'offeredPoints' as const : 'requestedPoints' as const)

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

export async function loadSide(name: string, nameKey: string, session: ClientSession | null) {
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
        cards: formatted.cards.map((card) => ({ name: card.name, group: card.group, quantity: card.quantity ?? 1, ...(card.combos?.length ? { combos: card.combos } : {}), ...(card.skin ? { skin: card.skin } : {}) })),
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

export async function savePool(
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

export async function saveDecks(decks: DeckState[], session: ClientSession) {
  for (const deck of decks) {
    await Decklist.updateOne({ _id: deck._id }, { $set: { cards: deck.cards, commander: deck.commander } }, { session })
  }
}

/**
 * Cards handed over in person (Paper Trade Cards): in one transaction, moves them from
 * the giver's cardpool to the receiver's and records the trade. Cards the receiver gave
 * the giver the same day, on paper or in an online trade, make it one Paper Trade.
 * Throws a 409 with the decks concerned while the giver has not agreed to cards leaving them.
 */
export async function sendPaperTrade(
  giver: { name: string, nameKey: string },
  receiver: { name: string, nameKey: string },
  cards: TradeCard[],
  acceptDeckRemoval: boolean,
) {
  const session = await mongoose.startSession()
  // Whether the receiver got a card off their wantlist (DEMONIC TUTOR, server/utils/tradeUnlocks).
  let wanted = false
  try {
    const sent = await session.withTransaction(async () => {
      wanted = false
      const [giverSide, receiverSide] = await Promise.all([
        loadSide(giver.name, giver.nameKey, session),
        loadSide(receiver.name, receiver.nameKey, session),
      ])
      if (!acceptDeckRemoval) {
        const deckImpact = deckRemovalImpact(giverSide.state, cards)
        if (deckImpact.length) {
          throw createError({
            statusCode: 409,
            statusMessage: 'Some of these cards are in your decks. Confirm that they may be removed.',
            data: { deckImpact },
          })
        }
      }

      const { changedDecks, moved } = planPaperTransfer(giverSide.state, receiverSide.state, cards)
      await savePool(giver, giverSide.pool, giverSide.state.cards, session)
      await savePool(receiver, receiverSide.pool, receiverSide.state.cards, session)
      await saveDecks(changedDecks, session)
      wanted = await removeReceivedFromWantlist(receiver.nameKey, moved.map((card) => card.name), session)

      const now = new Date()
      const today = await findOneWayTradesToday(giver.nameKey, receiver.nameKey, now, session)
      const { answered, sameWay } = matchPaperCards(today, giver.nameKey)
      const lastEvent = tradeEvent(answered ? 'paper-matched' : 'paper', giver, describeCards(moved.map((card) => card.name)))

      // Into the trade it answers, or the one this player started today; else a trade of its own.
      const existing = answered ?? sameWay
      if (existing) {
        const trade = await Trade.findByIdAndUpdate(
          existing._id,
          {
            $push: { [giverField(existing, giver.nameKey)]: { $each: moved } },
            $set: { paper: true, closedAt: now, lastEvent },
            $inc: { revision: 1 },
          },
          { new: true, session },
        ).lean()
        return { trade: trade!, matched: Boolean(answered) }
      }
      const [created] = await Trade.create([{
        requester: giver.name,
        requesterKey: giver.nameKey,
        owner: receiver.name,
        ownerKey: receiver.nameKey,
        requestedCards: [],
        offeredCards: moved,
        status: 'closed',
        outcome: 'completed',
        closedAt: now,
        paper: true,
        revision: 1,
        lastEvent,
      }], { session })
      return { trade: created!.toObject(), matched: false }
    })
    noteTradeCompleted([receiver], wanted ? [receiver] : [])
    return sent
  } finally {
    await session.endSession()
  }
}

/** Refuses L-Points a player does not have (any more). */
export async function assertPointsCovered(
  player: { name: string, nameKey: string },
  points: number,
  earned: Map<string, number>,
  session: ClientSession,
) {
  if (!points) return
  const balance = await loosterPointBalance(player.nameKey, earned, session)
  if (balance < points) {
    throw new TradeTransferError(`${player.name} only has ${describePoints(Math.max(0, balance))} left, not the ${formatLoosterPoints(points)} in this trade`)
  }
}

/**
 * Completes a trade both players confirmed: in one transaction, closes it and
 * moves the cards. Its L-Points change hands by it being completed: balances
 * count them from there (see ./loosterBalance). Returns false when it was not
 * (or no longer) ready, e.g. because the other confirmation settled it first.
 */
export async function settleTrade(tradeId: unknown, actor: { name: string, nameKey: string }) {
  // What players earned comes from replaying the league: worked out before the transaction, which stays short.
  const pending = await Trade.findById(tradeId).select('requestedPoints offeredPoints requester requesterKey owner ownerKey').lean()
  const earned = pending?.requestedPoints || pending?.offeredPoints ? await loadEarnedLoosterPoints() : new Map<string, number>()

  const session = await mongoose.startSession()
  try {
    // Who got a card off their wantlist, in the order the trade names them (DEMONIC TUTOR).
    const wanted: TradeParty[] = []
    const settled = await session.withTransaction(() => {
      wanted.length = 0
      return settleReadyTrade(tradeId, actor, earned, session, wanted)
    })
    if (settled && pending) noteTradeCompleted([{ name: pending.requester, nameKey: pending.requesterKey }, { name: pending.owner, nameKey: pending.ownerKey }], wanted)
    return settled
  } finally {
    await session.endSession()
  }
}

/** settleTrade within a transaction of the caller's. `earned` comes from loadEarnedLoosterPoints. */
export async function settleReadyTrade(
  tradeId: unknown,
  actor: { name: string, nameKey: string },
  earned: Map<string, number>,
  session: ClientSession,
  /** Filled with the players who received a card off their wantlist: requester first. */
  wanted: TradeParty[] = [],
) {
  const ready = await Trade.findOne({ _id: tradeId, status: 'open', requesterConfirmed: true, ownerConfirmed: true })
    .session(session).lean()
  if (!ready) return false
  // While the trade is still open, so the balances do not count it yet. Both cardpools are
  // written below, also without cards: two trades of one player never settle side by side.
  await assertPointsCovered({ name: ready.requester, nameKey: ready.requesterKey }, ready.offeredPoints ?? 0, earned, session)
  await assertPointsCovered({ name: ready.owner, nameKey: ready.ownerKey }, ready.requestedPoints ?? 0, earned, session)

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
  if (!trade) return false
  // Online, the cards only move in the cardpools: each player who gives some still has to hand them over.
  const exchange = {
    ...(trade.offeredCards?.length ? { requesterExchanged: false } : {}),
    ...(trade.requestedCards?.length ? { ownerExchanged: false } : {}),
  }
  await Trade.updateOne({ _id: trade._id }, { $set: exchange }, { session })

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
  await saveDecks(changedDecks, session)
  // Cards each player received leave their wantlist.
  // onlyPoints: they gave L-Points and no cards for it (VAMPIRIC TUTOR).
  if (await removeReceivedFromWantlist(requester.nameKey, (trade.requestedCards ?? []).map((card) => card.name), session)) {
    wanted.push({ ...requester, onlyPoints: !trade.offeredCards?.length && (trade.offeredPoints ?? 0) > 0 })
  }
  if (await removeReceivedFromWantlist(owner.nameKey, (trade.offeredCards ?? []).map((card) => card.name), session)) {
    wanted.push({ ...owner, onlyPoints: !trade.requestedCards?.length && (trade.requestedPoints ?? 0) > 0 })
  }

  // One player's cards only, and the other handed theirs over in person that day: one Paper Trade.
  const half = await findPaperHalf(trade, session)
  if (half) await joinPaperHalf(trade, half, session)
  return true
}
