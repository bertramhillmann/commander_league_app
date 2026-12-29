import { Cardpool } from '../models/Cardpool'
import { PendingGame } from '../models/PendingGame'
import { ShopReturn } from '../models/ShopReturn'
import { Ticket } from '../models/Ticket'
import { Trade } from '../models/Trade'
import { normalizeStoredCards } from './cardpoolCards'
import { pendingLoostersFor } from './loosterWitness'
import { formatTrade, visibleTradesFilter } from './trades'
import { describeLogCards } from '~/utils/adminLog'
import { cardsExchanged, type TradeRecord } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatDay } from '~/utils/leagueTimeline'
import { formatLoosterPoints } from '~/utils/loosterPoints'
import { awaitsWitness } from '~/utils/loosterWitness'
import type { LoosterPurchaseRecord } from '~/utils/loosterPurchases'
import type { TaskEntry, TaskGroup } from '~/utils/tasks'
import { TICKET_CATEGORY_LABELS } from '~/utils/tickets'
import { leagueDayOf } from '~/utils/timeZone'

// Cards named one by one in a task; the rest are counted.
const MAX_NAMED_CARDS = 4

const count = (amount: number, noun: string) => `${amount} ${noun}${amount === 1 ? '' : 's'}`

function cardList(names: string[]) {
  const copies = new Map<string, number>()
  for (const name of names) copies.set(name, (copies.get(name) ?? 0) + 1)
  return describeLogCards([...copies].map(([name, quantity]) => ({ name, quantity })), MAX_NAMED_CARDS)
}

/** A trade from the player's side. */
function ownSide(trade: TradeRecord, key: string) {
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

function openTradeTask(trade: TradeRecord, key: string): TaskEntry {
  const { other, gives, gets, confirmed, otherConfirmed } = ownSide(trade, key)
  const describe = ({ cards, points }: typeof gives) => [
    ...(cards.length ? [count(cards.length, 'card')] : []),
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

function loosterTask(purchase: LoosterPurchaseRecord): TaskEntry {
  return {
    player: purchase.playerName,
    text: [purchase.name || 'Looster', purchase.set.toUpperCase(), purchase.date && formatDay(purchase.date)].filter(Boolean).join(' · '),
    path: '/shop',
  }
}

async function playerTasks(key: string): Promise<TaskGroup[]> {
  const [unexchanged, open] = await Promise.all([
    Trade.find({ status: 'closed', $or: [{ requesterKey: key, requesterExchanged: false }, { ownerKey: key, ownerExchanged: false }] })
      .sort({ closedAt: 1 }).lean(),
    Trade.find({ ...visibleTradesFilter(key), status: 'open' }).sort({ updatedAt: -1 }).lean(),
  ])
  const openTasks = open.map((trade) => openTradeTask(formatTrade(trade), key))
  return [
    {
      title: 'Cards to hand over',
      tasks: unexchanged.map(formatTrade)
        .map((trade) => ({ trade, side: ownSide(trade, key) }))
        .filter(({ trade, side }) => cardsExchanged(trade, side.isRequester) === false)
        .map(({ trade, side }) => ({ player: side.other, text: cardList(side.gives.cards.map((card) => card.name)), tradeId: trade.id })),
    },
    // Those the other player has to answer come last.
    { title: 'Open trades', tasks: [...openTasks.filter((task) => !task.waiting), ...openTasks.filter((task) => task.waiting)] },
  ]
}

async function adminTasks(): Promise<TaskGroup[]> {
  const [pools, returns, games, tickets] = await Promise.all([
    Cardpool.find({ 'cards.irregular': true }).select('playerName cards').sort({ playerNameKey: 1 }).lean(),
    ShopReturn.find({ status: { $in: ['pending', 'processing'] } }).sort({ requestedAt: 1, _id: 1 }).lean(),
    PendingGame.find({}).sort({ createdAt: 1 }).lean(),
    Ticket.find({ status: 'open' }).sort({ createdAt: 1 }).lean(),
  ])
  return [
    {
      title: 'Irregular cards to review',
      tasks: pools.map((pool) => ({
        player: pool.playerName,
        text: cardList(normalizeStoredCards(pool.cards).filter((card) => card.irregular).map((card) => card.name)),
        path: '/admin/log',
      })),
    },
    {
      title: 'Shop returns to decide',
      tasks: returns.map((entry) => ({ player: entry.player, text: entry.purchase.name, path: '/admin/returns' })),
    },
    {
      title: 'Paper games to approve',
      tasks: games.map((game) => ({
        player: game.submittedBy,
        text: `${formatDay(leagueDayOf(game.date))} · ${count(game.players.length, 'player')}`,
        path: '/gameList',
      })),
    },
    {
      title: 'Open tickets',
      tasks: tickets.map((ticket) => ({
        player: ticket.author,
        text: `${TICKET_CATEGORY_LABELS[ticket.category]}: ${ticket.title}`,
        path: `/tickets?ticket=${ticket._id}`,
      })),
    },
  ]
}

/** Everything the player still has to do, and for admins the open admin work. Only groups with something in them. */
export async function listTasks(user: string, admin: boolean): Promise<TaskGroup[]> {
  const key = normalizeDeckIdentityKey(user)
  const [own, forAdmins, loosters] = await Promise.all([
    playerTasks(key),
    admin ? adminTasks() : [],
    pendingLoostersFor(user, admin),
  ])
  return [
    ...own,
    { title: 'Loosters to confirm as witness', tasks: loosters.filter((purchase) => awaitsWitness(purchase, user)).map(loosterTask) },
    ...[
      ...forAdmins,
      // One still waiting for its witness is the witness's task; once they declined, only an admin can confirm it.
      { title: 'Loosters declined by their witness', tasks: loosters.filter((purchase) => purchase.witness?.status === 'declined').map(loosterTask) },
    ].map((group) => ({ ...group, admin: true })),
  ].filter((group) => group.tasks.length)
}
