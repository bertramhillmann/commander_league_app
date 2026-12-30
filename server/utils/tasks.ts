import { Cardpool } from '../models/Cardpool'
import { PendingGame } from '../models/PendingGame'
import { ShopReturn } from '../models/ShopReturn'
import { Ticket } from '../models/Ticket'
import { Trade } from '../models/Trade'
import { normalizeStoredCards } from './cardpoolCards'
import { crossTradeTasks } from './crossTrades'
import { pendingLoostersFor } from './loosterWitness'
import { formatTrade, visibleTradesFilter } from './trades'
import { describeLogCards } from '~/utils/adminLog'
import { cardsExchanged, type TradeRecord } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatDay } from '~/utils/leagueTimeline'
import { formatLoosterPoints } from '~/utils/loosterPoints'
import { awaitsWitness } from '~/utils/loosterWitness'
import type { LoosterPurchaseRecord } from '~/utils/loosterPurchases'
import type { NoteEntry, NoteGroup } from '~/utils/chatNotes'
import { TICKET_CATEGORY_LABELS } from '~/utils/tickets'
import { leagueDayOf } from '~/utils/timeZone'

// Cards named one by one in a task; the rest are counted.
const MAX_NAMED_CARDS = 4

export const countOf = (amount: number, noun: string) => `${amount} ${noun}${amount === 1 ? '' : 's'}`

/** "2× Sol Ring, Opt and 3 more" */
export function cardList(names: string[]) {
  const copies = new Map<string, number>()
  for (const name of names) copies.set(name, (copies.get(name) ?? 0) + 1)
  return describeLogCards([...copies].map(([name, quantity]) => ({ name, quantity })), MAX_NAMED_CARDS)
}

/** A trade from the player's side. */
export function ownSide(trade: TradeRecord, key: string) {
  const isRequester = normalizeDeckIdentityKey(trade.requester) === key
  const requested = { cards: trade.requestedCards, points: trade.requestedPoints }
  const offered = { cards: trade.offeredCards, points: trade.offeredPoints }
  return {
    isRequester,
    other: isRequester ? trade.owner : trade.requester,
    gives: isRequester ? offered : requested,
    gets: isRequester ? requested : offered,
    confirmed: isRequester ? trade.requesterConfirmed : trade.ownerConfirmed,
    otherConfirmed: isRequester ? trade.ownerConfirmed : trade.requesterConfirmed,
  }
}

function openTradeTask(trade: TradeRecord, key: string): NoteEntry {
  const { other, gives, gets, confirmed, otherConfirmed } = ownSide(trade, key)
  const describe = ({ cards, points }: typeof gives) => [
    ...(cards.length ? [countOf(cards.length, 'card')] : []),
    ...(points ? [`${formatLoosterPoints(points)} L-Points`] : []),
  ].join(' + ') || 'nothing yet'
  const state = confirmed ? 'waiting for their confirmation' : otherConfirmed ? 'they confirmed, your turn' : 'not confirmed yet'
  return {
    player: other,
    text: `You give ${describe(gives)}, you get ${describe(gets)}: ${state}`,
    tradeId: trade.id,
    ...(confirmed ? { waiting: true } : {}),
  }
}

export function loosterTask(purchase: LoosterPurchaseRecord): NoteEntry {
  return {
    player: purchase.playerName,
    text: [purchase.name || 'Looster', purchase.set.toUpperCase(), purchase.date && formatDay(purchase.date)].filter(Boolean).join(' · '),
    path: '/shop',
  }
}

/** For an admin: it opens in the admin popup instead of the shop. */
function declinedLoosterTask(purchase: LoosterPurchaseRecord): NoteEntry {
  const { path: _path, ...task } = loosterTask(purchase)
  return { ...task, adminTask: { kind: 'looster', player: purchase.playerName, id: purchase.id } }
}

async function playerTasks(key: string): Promise<NoteGroup[]> {
  const [unexchanged, open, crossTrades] = await Promise.all([
    Trade.find({ status: 'closed', $or: [{ requesterKey: key, requesterExchanged: false }, { ownerKey: key, ownerExchanged: false }] })
      .sort({ closedAt: 1 }).lean(),
    Trade.find({ ...visibleTradesFilter(key), status: 'open' }).sort({ updatedAt: -1 }).lean(),
    crossTradeTasks(key),
  ])
  const openTasks = open.map((trade) => openTradeTask(formatTrade(trade), key))
  return [
    {
      title: 'Cards to hand over',
      entries: unexchanged.map(formatTrade)
        .map((trade) => ({ trade, side: ownSide(trade, key) }))
        .filter(({ trade, side }) => cardsExchanged(trade, side.isRequester) === false)
        .map(({ trade, side }) => ({ player: side.other, text: cardList(side.gives.cards.map((card) => card.name)), tradeId: trade.id })),
    },
    // Those the other player has to answer come last.
    { title: 'Open trades', entries: [...openTasks.filter((task) => !task.waiting), ...openTasks.filter((task) => task.waiting)] },
    { title: 'Open cross trades', entries: crossTrades },
  ]
}

async function adminTasks(): Promise<NoteGroup[]> {
  const [pools, returns, games, tickets] = await Promise.all([
    Cardpool.find({ 'cards.irregular': true }).select('playerName cards').sort({ playerNameKey: 1 }).lean(),
    ShopReturn.find({ status: { $in: ['pending', 'processing'] } }).sort({ requestedAt: 1, _id: 1 }).lean(),
    PendingGame.find({}).sort({ createdAt: 1 }).lean(),
    Ticket.find({ status: 'open' }).sort({ createdAt: 1 }).lean(),
  ])
  return [
    {
      title: 'Irregular cards to review',
      entries: pools.map((pool) => ({
        player: pool.playerName,
        text: cardList(normalizeStoredCards(pool.cards).filter((card) => card.irregular).map((card) => card.name)),
        adminTask: { kind: 'cards' as const, player: pool.playerName },
      })),
    },
    {
      title: 'Shop returns to decide',
      entries: returns.map((entry) => ({ player: entry.player, text: entry.purchase.name, adminTask: { kind: 'return' as const, player: entry.player, id: entry._id.toString() } })),
    },
    {
      title: 'Paper games to approve',
      entries: games.map((game) => ({
        player: game.submittedBy,
        text: `${formatDay(leagueDayOf(game.date))} · ${countOf(game.players.length, 'player')}`,
        adminTask: { kind: 'game' as const, player: game.submittedBy, id: game._id.toString() },
      })),
    },
    {
      title: 'Open tickets',
      entries: tickets.map((ticket) => ({
        player: ticket.author,
        text: `${TICKET_CATEGORY_LABELS[ticket.category]}: ${ticket.title}`,
        adminTask: { kind: 'ticket' as const, player: ticket.author, id: ticket._id.toString() },
      })),
    },
  ]
}

/** Everything the player still has to do, and for admins the open admin work. Only groups with something in them. */
export async function listTasks(user: string, admin: boolean): Promise<NoteGroup[]> {
  const key = normalizeDeckIdentityKey(user)
  const [own, forAdmins, loosters] = await Promise.all([
    playerTasks(key),
    admin ? adminTasks() : [],
    pendingLoostersFor(user, admin),
  ])
  return [
    ...own,
    { title: 'Loosters to confirm as witness', entries: loosters.filter((purchase) => awaitsWitness(purchase, user)).map(loosterTask) },
    ...[
      ...forAdmins,
      // One still waiting for its witness is the witness's task; once they declined, only an admin can confirm it.
      { title: 'Loosters declined by their witness', entries: loosters.filter((purchase) => purchase.witness?.status === 'declined').map(declinedLoosterTask) },
    ].map((group) => ({ ...group, admin: true })),
  ].filter((group) => group.entries.length)
}
