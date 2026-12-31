import mongoose from 'mongoose'
import type { H3Event } from 'h3'
import { Cardpool } from '../models/Cardpool'
import { Decklist } from '../models/Decklist'
import { Player } from '../models/Player'
import { Wantlist } from '../models/Wantlist'
import { Trade } from '../models/Trade'
import { Notification } from '../models/Notification'
import { CrossTrade, type CrossTradeEventKind, type ICrossTrade, type ICrossTradeCard } from '../models/CrossTrade'
import { noteTradeCompleted } from './tradeUnlocks'
import { getPlayerSession } from './playerAuth'
import { normalizeStoredCards } from './cardpoolCards'
import { formatCardpoolDeck } from './decklists'
import { cardPricesInCents } from './cardPrices'
import { loadEarnedLoosterPoints, loadRecentEarnedLoosterPoints, tradedLoosterPoints } from './loosterBalance'
import { assertPointsCovered, describeCards, describePoints, loadSide, saveDecks, savePool } from './trades'
import { deckRemovalImpact, planTradeTransfer, TradeTransferError } from './tradeTransfer'
import { removeReceivedFromWantlist } from './wantlist'
import { buildCardDeckUsage, cardNameKey, isTradableCard, type CardpoolCardRecord, type TradeCard } from '~/utils/cardpool'
import type { NoteEntry } from '~/utils/chatNotes'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { roundLoosterPoints } from '~/utils/loosterPoints'
import {
  crossTradeBalances,
  crossTradeOrder,
  settleCrossTrade,
  type CrossTradeCard,
  type CrossTradePlayer,
  type CrossTradeRecord,
  type CrossTradeTransfer,
} from '~/utils/crossTrades'

type StoredCrossTrade = Omit<ICrossTrade, '_id'> & { _id: { toString(): string } }

// ── Who can give and wants what ─────────────────────────────────────────────

/**
 * Every active player as the cross trade planner sees them: their wantlist, the copies
 * nobody uses (decks share one copy, so a card in a deck or Maybeboard keeps one back),
 * priced, and their L-Points. Only cards someone wants are priced.
 */
export async function loadCrossTradePlayers(): Promise<CrossTradePlayer[]> {
  const players = await Player.find({ dormant: { $ne: true } }).select('name nameKey purchases.cost').lean()
  const keys = players.map((player) => player.nameKey)
  const [pools, decks, wantlists, earned, traded] = await Promise.all([
    Cardpool.find({ playerNameKey: { $in: keys } }).select('playerNameKey cards').lean(),
    Decklist.find({ playerNameKey: { $in: keys } }).select('playerNameKey commanderName commanderNameKey cards groups commander name').lean(),
    Wantlist.find({ playerNameKey: { $in: keys } }).select('playerNameKey cards.nameKey').lean(),
    loadRecentEarnedLoosterPoints(),
    tradedLoosterPoints(),
  ])
  const wantsOf = new Map(wantlists.map((list) => [list.playerNameKey, [...new Set((list.cards ?? []).map((card) => card.nameKey))]]))
  const wantedByAnyone = new Set([...wantsOf.values()].flat())
  const poolOf = new Map(pools.map((pool) => [pool.playerNameKey, normalizeStoredCards(pool.cards)]))
  const decksOf = new Map<string, typeof decks>()
  for (const deck of decks) decksOf.set(deck.playerNameKey, [...(decksOf.get(deck.playerNameKey) ?? []), deck])

  // Free entries whose priced copy is foil (only when the giver has no non-foil copy).
  const foilEntries = new WeakSet<object>()
  const result: CrossTradePlayer[] = players.map((player) => {
    const formatted = (decksOf.get(player.nameKey) ?? []).map((deck) => formatCardpoolDeck(deck))
    const usage = buildCardDeckUsage(formatted)
    const commanders = new Set(formatted.map((deck) => cardNameKey(deck.commander ?? '')))
    const copies = new Map<string, { total: number, regular: CardpoolCardRecord[] }>()
    for (const card of poolOf.get(player.nameKey) ?? []) {
      const key = cardNameKey(card.name)
      if (!wantedByAnyone.has(key) || !isTradableCard(card.name)) continue
      const entry = copies.get(key) ?? { total: 0, regular: [] }
      entry.total += 1
      if (!card.irregular) entry.regular.push(card)
      copies.set(key, entry)
    }
    const free = [...copies].flatMap(([key, { total, regular }]) => {
      const cardUsage = usage.get(key)
      const used = Boolean(cardUsage?.decks.length || cardUsage?.maybeboards.length || commanders.has(key))
      const count = Math.min(regular.length, total - (used ? 1 : 0))
      if (count < 1) return []
      // The copy a trade hands over first (see moveCards): a non-foil one when there is one (a
      // cross trade names no foil), and one not tied to a Looster.
      const plain = regular.some((card) => !card.foil) ? regular.filter((card) => !card.foil) : regular
      const copy = plain.find((card) => !card.purchaseId) ?? plain[0]!
      const entry = { key, name: copy.name, ...(copy.printing ? { printing: copy.printing } : {}), count, valueCents: null as number | null }
      if (copy.foil) foilEntries.add(entry)
      return [entry]
    })
    const spent = (player.purchases ?? []).reduce((sum, purchase) => sum + Number(purchase?.cost ?? 0), 0)
    return {
      key: player.nameKey,
      name: player.name,
      wants: wantsOf.get(player.nameKey) ?? [],
      free,
      points: roundLoosterPoints((earned.get(player.nameKey) ?? 0) - spent + (traded.get(player.nameKey) ?? 0)),
    }
  })

  const priced = result.flatMap((player) => player.free)
  const prices = await cardPricesInCents(priced.map((card) => ({ name: card.name, ...(card.printing ? { printing: card.printing } : {}), ...(foilEntries.has(card) ? { foil: true } : {}) })))
  priced.forEach((card, index) => {
    card.valueCents = prices[index] ?? null
  })
  return result
}

/** Transfers named by players' names (as a client sends them) with the cards as they are now. */
export function resolveTransfers(players: CrossTradePlayer[], sent: unknown): CrossTradeTransfer[] {
  if (!Array.isArray(sent) || !sent.length || sent.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'transfers are required' })
  }
  const keyOf = (name: unknown) => {
    if (typeof name !== 'string') return ''
    return players.find((player) => player.name === name)?.key ?? normalizeDeckIdentityKey(name)
  }
  return sent.map((entry) => {
    const { from, to, card } = (entry ?? {}) as { from?: unknown, to?: unknown, card?: { name?: unknown } }
    const name = typeof card?.name === 'string' ? card.name.trim() : ''
    if (!name) throw createError({ statusCode: 400, statusMessage: 'Every transfer needs a card' })
    const fromKey = keyOf(from)
    const copy = players.find((player) => player.key === fromKey)?.free.find((free) => free.key === cardNameKey(name))
    return {
      from: fromKey,
      to: keyOf(to),
      card: copy
        ? { name: copy.name, ...(copy.printing ? { printing: copy.printing } : {}), valueCents: copy.valueCents }
        : { name, valueCents: null },
    }
  })
}

// ── Records ─────────────────────────────────────────────────────────────────

const plainCard = ({ name, printing, valueCents }: ICrossTradeCard): CrossTradeCard =>
  ({ name, ...(printing?.set ? { printing } : {}), valueCents: valueCents ?? null })

/** A planned cross trade, not proposed yet. */
export function planRecord(players: CrossTradePlayer[], asking: string, transfers: CrossTradeTransfer[]): CrossTradeRecord {
  const name = (key: string) => players.find((player) => player.key === key)?.name ?? key
  const keys = crossTradeOrder(asking, transfers)
  const { pairs, balances, seller } = settleCrossTrade(keys, transfers)
  return {
    createdBy: name(asking),
    status: 'plan',
    participants: balances.map(({ key, ...balance }) => ({ name: name(key), confirmed: false, ...balance, ...(key === seller ? { seller: true } : {}) })),
    pairs: pairs.map((pair) => ({ ...pair, a: name(pair.a), b: name(pair.b) })),
    transfers: transfers.map((transfer) => ({ from: name(transfer.from), to: name(transfer.to), card: transfer.card })),
  }
}

const storedTransfers = (trade: StoredCrossTrade): CrossTradeTransfer[] =>
  trade.transfers.map((transfer) => ({ from: transfer.fromKey, to: transfer.toKey, card: plainCard(transfer.card) }))

const storedPairs = (trade: StoredCrossTrade) =>
  trade.pairs.map((pair) => ({
    a: pair.aKey,
    b: pair.bKey,
    aGives: pair.aGives.map(plainCard),
    bGives: pair.bGives.map(plainCard),
    aPays: pair.aPays ?? 0,
    bPays: pair.bPays ?? 0,
  }))

export function formatCrossTrade(trade: StoredCrossTrade): CrossTradeRecord {
  const names = new Map(trade.participants.map((participant) => [participant.nameKey, participant.name]))
  const name = (key: string) => names.get(key) ?? key
  const keys = trade.participants.map((participant) => participant.nameKey)
  const pairs = storedPairs(trade)
  const balances = crossTradeBalances(keys, storedTransfers(trade), pairs)
  return {
    id: trade._id.toString(),
    createdBy: trade.createdBy,
    status: trade.status === 'closed' ? 'closed' : 'open',
    ...(trade.outcome ? { outcome: trade.outcome } : {}),
    ...(trade.closedBy ? { closedBy: trade.closedBy } : {}),
    participants: trade.participants.map((participant, index) => ({
      name: participant.name,
      confirmed: trade.status === 'closed' ? trade.outcome === 'completed' : Boolean(participant.confirmed),
      givenCents: balances[index]!.givenCents,
      receivedCents: balances[index]!.receivedCents,
      points: balances[index]!.points,
      netCents: balances[index]!.netCents,
      ...(participant.nameKey === trade.sellerKey ? { seller: true } : {}),
    })),
    pairs: pairs.map((pair) => ({ ...pair, a: name(pair.a), b: name(pair.b) })),
    transfers: storedTransfers(trade).map((transfer) => ({ from: name(transfer.from), to: name(transfer.to), card: transfer.card })),
    ...(trade.tradeIds?.length ? { tradeIds: trade.tradeIds } : {}),
    ...(trade.createdAt ? { createdAt: new Date(trade.createdAt).toISOString() } : {}),
  }
}

/** The cross trade named in the route, for one of its players (anyone else gets a 404). */
export async function loadCrossTradeForParticipant(event: H3Event) {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  const id = getRouterParam(event, 'id') ?? ''
  if (!mongoose.isValidObjectId(id)) throw createError({ statusCode: 404, statusMessage: 'Cross trade not found' })
  const trade = await CrossTrade.findById(id).lean()
  const key = normalizeDeckIdentityKey(session.user)
  const participant = trade?.participants.find((entry) => entry.nameKey === key)
  if (!trade || !participant) throw createError({ statusCode: 404, statusMessage: 'Cross trade not found' })
  return { trade, me: { name: participant.name, nameKey: participant.nameKey } }
}

// ── Missives ────────────────────────────────────────────────────────────────

function describeShare(trade: StoredCrossTrade, record: CrossTradeRecord, key: string) {
  const gets = trade.transfers.filter((transfer) => transfer.toKey === key).map((transfer) => transfer.card.name)
  const gives = trade.transfers.filter((transfer) => transfer.fromKey === key).map((transfer) => transfer.card.name)
  const points = record.participants[trade.participants.findIndex((entry) => entry.nameKey === key)]?.points ?? 0
  return [
    gets.length ? `you get ${describeCards(gets)}` : '',
    gives.length ? `you give ${describeCards(gives)}` : '',
    points > 0 ? `you get ${describePoints(points)}` : points < 0 ? `you pay ${describePoints(-points)}` : '',
  ].filter(Boolean).join(', ')
}

/** The open cross trades of a player, as @tasks lists them: theirs to confirm first. */
export async function crossTradeTasks(key: string): Promise<NoteEntry[]> {
  const open = await CrossTrade.find({ 'participants.nameKey': key, status: 'open' }).sort({ updatedAt: -1 }).lean()
  const tasks = open.map((trade) => {
    const record = formatCrossTrade(trade)
    const others = trade.participants.filter((participant) => participant.nameKey !== key).map((participant) => participant.name)
    const confirmed = trade.participants.find((participant) => participant.nameKey === key)?.confirmed ?? false
    const missing = trade.participants.filter((participant) => !participant.confirmed).length
    const state = confirmed ? `waiting for ${missing} more` : missing === 1 ? 'everyone else confirmed, your turn' : 'not confirmed yet'
    return {
      text: `With ${describeNames(others)}: ${describeShare(trade, record, key) || 'nothing for you'}: ${state}`,
      players: others,
      crossTradeId: record.id!,
      ...(confirmed ? { waiting: true } : {}),
    }
  })
  return [...tasks.filter((task) => !task.waiting), ...tasks.filter((task) => task.waiting)]
}

const describeNames = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

/** Tells every player of the cross trade but `actor` what happened. Never throws. */
export async function notifyCrossTrade(trade: StoredCrossTrade, kind: CrossTradeEventKind, actor: { name: string, nameKey: string }) {
  const id = trade._id.toString()
  const players = trade.participants.map((participant) => participant.name)
  const confirmed = trade.participants.filter((participant) => participant.confirmed).length
  const total = trade.participants.length
  const eventId = `cross-trade:${id}:${kind}:${actor.nameKey}:${Date.now()}`
  const record = formatCrossTrade(trade)
  try {
    await Promise.all(trade.participants.filter((participant) => participant.nameKey !== actor.nameKey).map((participant) => {
      const share = describeShare(trade, record, participant.nameKey)
      const text = (() => {
        switch (kind) {
          case 'created': return {
            title: 'Cross trade proposed',
            message: `${actor.name} proposes a cross trade of ${total} players: ${share}. Everyone has to confirm it.`,
          }
          case 'confirmed': return {
            title: `${actor.name} confirmed the cross trade`,
            message: `${confirmed} of ${total} players confirmed${participant.confirmed ? '' : '. Confirm it too to complete it'}.`,
          }
          case 'unconfirmed': return { title: 'Confirmation withdrawn', message: `${actor.name} withdrew their confirmation of the cross trade.` }
          case 'completed': return {
            title: 'Cross trade completed',
            message: `Everything changed hands (${share}). It is now ${trade.tradeIds?.length ?? 'several'} ordinary trades: hand over or send the cards you give.`,
          }
          case 'cancelled': return { title: 'Cross trade cancelled', message: `${actor.name} called off the cross trade.` }
        }
      })()
      return Notification.create({
        recipientKey: participant.nameKey,
        sourceEventId: eventId,
        type: kind === 'created' ? 'cross-trade.created' : 'cross-trade.updated',
        ...text,
        // Cross trade missives carry the cross trade's id here; their type tells it apart from a trade's.
        tradeId: id,
        players,
        createdAt: new Date(),
      }).catch((error) => {
        if (error?.code !== 11000) console.warn('[Cross trade] Could not notify a player', error?.message)
      })
    }))
  } catch (error: any) {
    console.warn('[Cross trade] Could not send missives', error?.message)
  }
}

// ── Settling ────────────────────────────────────────────────────────────────

const tradeCard = ({ name, printing }: ICrossTradeCard, foil = false): TradeCard => ({ name, ...(printing?.set ? { printing } : {}), ...(foil ? { foil: true } : {}) })

/** Names whose copies the giver has are all foil: only then the card is traded (and priced) as foil. */
function allFoilNames(cards: CardpoolCardRecord[]) {
  const seen = new Map<string, boolean>()
  for (const card of cards) {
    const key = cardNameKey(card.name)
    seen.set(key, (seen.get(key) ?? true) && Boolean(card.foil))
  }
  return new Set([...seen].filter(([, foil]) => foil).map(([key]) => key))
}

/**
 * Completes a cross trade everyone confirmed: in one transaction, moves every card, checks
 * the L-Points, and records it as ordinary completed trades, one per pair of players (from
 * there on, balances and "hand over" tasks count them like any trade). Returns the closed
 * cross trade, or null when it was not (or no longer) ready. Throws TradeTransferError
 * when a card or L-Points are no longer there.
 */
export async function settleCrossTradeNow(id: unknown, actor: { name: string, nameKey: string }) {
  const pending = await CrossTrade.findById(id).select('pairs').lean()
  const earned = pending?.pairs.some((pair) => pair.aPays || pair.bPays) ? await loadEarnedLoosterPoints() : new Map<string, number>()

  const session = await mongoose.startSession()
  // Who got a card off their wantlist, in the participants' order (DEMONIC TUTOR, server/utils/tradeUnlocks).
  const wanted: Array<{ name: string, nameKey: string, onlyPoints?: boolean }> = []
  try {
    const settled = await session.withTransaction(async () => {
      wanted.length = 0
      const filter = { _id: id, status: 'open', 'participants.confirmed': { $ne: false } }
      const ready = await CrossTrade.findOne(filter).session(session).lean()
      if (!ready) return null
      const keys = ready.participants.map((participant) => participant.nameKey)
      const names = new Map(ready.participants.map((participant) => [participant.nameKey, participant.name]))
      const player = (key: string) => ({ name: names.get(key) ?? key, nameKey: key })

      for (const balance of crossTradeBalances(keys, storedTransfers(ready), storedPairs(ready))) {
        if (balance.points < 0) await assertPointsCovered(player(balance.key), -balance.points, earned, session)
      }

      const sides = new Map<string, Awaited<ReturnType<typeof loadSide>>>()
      for (const key of keys) sides.set(key, await loadSide(names.get(key)!, key, session))
      // Proposed with cards nobody used: one put in a deck since stays, and the cross trade waits.
      for (const key of keys) {
        const given = ready.transfers.filter((transfer) => transfer.fromKey === key).map((transfer) => tradeCard(transfer.card))
        const impact = given.length ? deckRemovalImpact(sides.get(key)!.state, given) : []
        if (impact.length) throw new TradeTransferError(`${names.get(key)} now plays ${impact[0]!.name} in a deck`)
      }
      // Taken before the transfer moves anything.
      const foilOf = new Map(keys.map((key) => [key, allFoilNames(sides.get(key)!.state.cards)]))
      const givenBy = (key: string) => (card: ICrossTradeCard) => tradeCard(card, foilOf.get(key)?.has(cardNameKey(card.name)))
      const changedDecks = ready.pairs.flatMap((pair) => planTradeTransfer(sides.get(pair.aKey)!.state, sides.get(pair.bKey)!.state, {
        requestedCards: pair.bGives.map(givenBy(pair.bKey)),
        offeredCards: pair.aGives.map(givenBy(pair.aKey)),
      }).changedDecks)
      for (const key of keys) await savePool(player(key), sides.get(key)!.pool, sides.get(key)!.state.cards, session)
      await saveDecks([...new Set(changedDecks)], session)
      for (const key of keys) {
        const received = ready.transfers.filter((transfer) => transfer.toKey === key).map((transfer) => transfer.card.name)
        if (await removeReceivedFromWantlist(key, received, session)) {
          // onlyPoints: they gave no card in it and paid L-Points in one of its pairs (VAMPIRIC TUTOR).
          const gaveCards = ready.transfers.some((transfer) => transfer.fromKey === key)
          const paid = ready.pairs.some((pair) => (pair.aKey === key && pair.aPays > 0) || (pair.bKey === key && pair.bPays > 0))
          wanted.push({ ...player(key), onlyPoints: !gaveCards && paid })
        }
      }

      // No lastEvent: the cross trade's own missive announces them (see plugins/notifications).
      const now = new Date()
      const trades = await Trade.create(ready.pairs.map((pair) => ({
        requester: names.get(pair.aKey),
        requesterKey: pair.aKey,
        owner: names.get(pair.bKey),
        ownerKey: pair.bKey,
        requestedCards: pair.bGives.map(givenBy(pair.bKey)),
        offeredCards: pair.aGives.map(givenBy(pair.aKey)),
        requestedPoints: pair.bPays ?? 0,
        offeredPoints: pair.aPays ?? 0,
        status: 'closed',
        outcome: 'completed',
        closedAt: now,
        requesterConfirmed: true,
        ownerConfirmed: true,
        revision: 1,
        crossTradeId: String(ready._id),
        ...(pair.aGives.length ? { requesterExchanged: false } : {}),
        ...(pair.bGives.length ? { ownerExchanged: false } : {}),
      })), { session, ordered: true })

      return await CrossTrade.findOneAndUpdate(filter, {
        $set: {
          status: 'closed',
          outcome: 'completed',
          closedAt: now,
          closedBy: actor.name,
          tradeIds: trades.map((trade) => String(trade._id)),
          lastEvent: { kind: 'completed', actor: actor.name, actorKey: actor.nameKey },
        },
      }, { new: true, session }).lean()
    })
    if (settled) noteTradeCompleted(settled.participants.map(({ name, nameKey }) => ({ name, nameKey })), wanted)
    return settled
  } finally {
    await session.endSession()
  }
}
