import type { ClientSession, Types } from 'mongoose'
import { Notification } from '../models/Notification'
import { Trade, type ITrade } from '../models/Trade'
import type { PaperHalf, TradeCard } from '~/utils/cardpool'
import { dayOf } from '~/utils/leagueTimeline'
import { leagueDayEnd, leagueDayStart } from '~/utils/timeZone'

// Trades done in person: each player scans the cards they hand over, and the cards move
// at once (sendPaperTrade in ./trades). What the two gave each other on the same day
// belongs together, so the second half is put into the first one's trade. The second
// half may also be an online trade in which only the other player gives cards.

type StoredTrade = ITrade & { _id: Types.ObjectId }
type TradeSides = Pick<ITrade, 'requesterKey' | 'requestedCards' | 'offeredCards' | 'requestedPoints' | 'offeredPoints'>

/** The field with the cards this player gives away in a trade. */
export function giverField(trade: Pick<ITrade, 'requesterKey'>, playerKey: string) {
  return trade.requesterKey === playerKey ? 'offeredCards' as const : 'requestedCards' as const
}

/** The only player giving cards or L-Points in a trade; null when both do (or none). */
function onlyGiver(trade: TradeSides & Pick<ITrade, 'ownerKey'>) {
  const requesterGives = (trade.offeredCards?.length ?? 0) > 0 || (trade.offeredPoints ?? 0) > 0
  const ownerGives = (trade.requestedCards?.length ?? 0) > 0 || (trade.requestedPoints ?? 0) > 0
  if (requesterGives === ownerGives) return null
  return requesterGives ? trade.requesterKey : trade.ownerKey
}

/** Completed trades between two players on the given days (YYYY-MM-DD) in which only one of them gave something (cards or L-Points), latest first. */
async function findOneWayTrades(leftKey: string, rightKey: string, days: string[], session: ClientSession | null) {
  return await Trade.find({
    status: 'closed',
    outcome: 'completed',
    demo: { $ne: true },
    $and: [
      { $or: [{ requesterKey: leftKey, ownerKey: rightKey }, { requesterKey: rightKey, ownerKey: leftKey }] },
      { $or: [...new Set(days)].map((day) => ({ closedAt: { $gte: new Date(leagueDayStart(day)), $lte: new Date(leagueDayEnd(day)) } })) },
      {
        $or: [
          { requestedCards: { $size: 0 }, requestedPoints: { $not: { $gt: 0 } } },
          { offeredCards: { $size: 0 }, offeredPoints: { $not: { $gt: 0 } } },
        ],
      },
    ],
  }).sort({ closedAt: -1 }).session(session).lean<StoredTrade[]>()
}

export function findOneWayTradesToday(leftKey: string, rightKey: string, now: Date, session: ClientSession) {
  return findOneWayTrades(leftKey, rightKey, [dayOf(now.getTime())], session)
}

/**
 * Where cards this player hands over today belong: into the other player's one-way trade
 * of today (answered), or with the cards they handed over themselves earlier today and
 * nobody answered yet (sameWay). `trades` are today's one-way trades, latest first.
 */
export function matchPaperCards<T extends TradeSides & Pick<ITrade, 'ownerKey' | 'paper'>>(trades: T[], giverKey: string) {
  const answered = trades.find((trade) => {
    const giver = onlyGiver(trade)
    return giver !== null && giver !== giverKey
  })
  return {
    answered,
    sameWay: answered ? undefined : trades.find((trade) => trade.paper && onlyGiver(trade) === giverKey),
  }
}

/**
 * Cards one of the two handed the other in person, still unanswered, on the day this
 * online trade was opened or today.
 */
export async function findPaperHalf(
  trade: Pick<ITrade, 'requesterKey' | 'ownerKey' | 'createdAt' | 'demo'>,
  session: ClientSession | null = null,
) {
  if (trade.demo) return null
  const now = Date.now()
  const days = [dayOf(now), dayOf(trade.createdAt ? new Date(trade.createdAt).getTime() : now)]
  const trades = await findOneWayTrades(trade.requesterKey, trade.ownerKey, days, session)
  return trades.find((entry) => entry.paper) ?? null
}

export function describePaperHalf(half: StoredTrade): PaperHalf {
  const fromRequester = onlyGiver(half) === half.requesterKey
  const cards: TradeCard[] = fromRequester ? half.offeredCards : half.requestedCards
  return {
    giver: fromRequester ? half.requester : half.owner,
    cards: cards.map(({ name, printing, foil }) => ({ name, ...(printing ? { printing } : {}), ...(foil ? { foil: true } : {}) })),
  }
}

/**
 * Puts a paper half into an online trade that just completed, when its giver gave nothing
 * in that trade. The half's own record goes; its notifications open the joined trade.
 */
export async function joinPaperHalf(trade: StoredTrade, half: StoredTrade, session: ClientSession) {
  const tradeGiver = onlyGiver(trade)
  const halfGiver = onlyGiver(half)
  if (!tradeGiver || !halfGiver || tradeGiver === halfGiver) return
  await Trade.updateOne(
    { _id: trade._id },
    { $set: { [giverField(trade, halfGiver)]: describePaperHalf(half).cards, paper: true } },
    { session },
  )
  await Trade.deleteOne({ _id: half._id }, { session })
  await Notification.updateMany({ tradeId: half._id.toString() }, { $set: { tradeId: trade._id.toString() } }, { session })
}
