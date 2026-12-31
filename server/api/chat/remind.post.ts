import { randomUUID } from 'node:crypto'
import { Notification } from '../../models/Notification'
import { Trade } from '../../models/Trade'
import { chatObstacle, publishChat } from '../../utils/chat'
import { requireChatPartner } from '../../utils/chatPartner'
import { cardList, ownSide } from '../../utils/tasks'
import { formatTrade } from '../../utils/trades'
import { grantUnlock } from '../../utils/unlocks'
import { cardsExchanged, type TradeRecord } from '~/utils/cardpool'
import type { TradeReminder } from '~/utils/chat'
import { formatLoosterPoints } from '~/utils/loosterPoints'
import { leagueDayOf } from '~/utils/timeZone'

const MAX_REMINDERS = 10

// YOU DIDN'T SAY THE MAGIC WORD ('nedry'): the first reminder that went out. Once handed out
// (here or before this process started), nothing more to do.
let nedrySettled = false
function noteReminderSent(me: { name: string, nameKey: string }) {
  if (nedrySettled) return
  nedrySettled = true
  grantUnlock('nedry', { name: me.name, nameKey: me.nameKey }).catch((error) => {
    nedrySettled = false
    console.error('[unlocks] Could not hand out nedry', error)
  })
}

/** What the player still has to do in a trade, or null. */
function reminderFor(trade: TradeRecord, playerKey: string): TradeReminder | null {
  const { isRequester, gives, gets, confirmed } = ownSide(trade, playerKey)
  const terms = ({ cards, points }: typeof gives) =>
    [cardList(cards.map((card) => card.name)), points ? `${formatLoosterPoints(points)} L-Points` : ''].filter(Boolean).join(' + ') || 'nothing yet'
  if (trade.status === 'open') {
    return confirmed || trade.unannounced ? null : { tradeId: trade.id, text: `Confirm: ${terms(gives)} for ${terms(gets)}` }
  }
  return cardsExchanged(trade, isRequester) === false
    ? { tradeId: trade.id, text: `Hand over: ${cardList(gives.cards.map((card) => card.name))}` }
    : null
}

/**
 * "@remind: trade" in a chat: names the trades between the two players in which the other one
 * still has something to do. { to }. A player who is offline gets a missive, once a day.
 */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ to?: unknown }>(event).catch(() => null)
  const { me, other } = await requireChatPartner(event, body?.to)

  const trades = await Trade.find({
    $and: [
      { $or: [{ requesterKey: me.nameKey, ownerKey: other.nameKey }, { requesterKey: other.nameKey, ownerKey: me.nameKey }] },
      { $or: [{ status: 'open' }, { status: 'closed', $or: [{ requesterExchanged: false }, { ownerExchanged: false }] }] },
    ],
  }).sort({ createdAt: 1 }).lean()
  const reminders = trades.map((trade) => reminderFor(formatTrade(trade), other.nameKey)).filter((entry) => entry !== null).slice(0, MAX_REMINDERS)
  if (!reminders.length) throw createError({ statusCode: 404, statusMessage: `${other.name} has nothing left to do in your trades` })

  const obstacle = chatObstacle(me.nameKey, other.nameKey)
  if (obstacle === 'busy') throw createError({ statusCode: 409, statusMessage: 'Too many messages at once' })
  if (!obstacle) {
    const message = publishChat({
      id: randomUUID(), from: me.nameKey, to: other.nameKey, fromName: me.name, text: 'Trade reminder', reminders,
    })
    noteReminderSent(me)
    return { message }
  }

  const more = reminders.length - 1
  const written = await Notification.updateOne(
    { sourceEventId: `trade-reminder:${me.nameKey}:${leagueDayOf(new Date())}`, recipientKey: other.nameKey },
    {
      $setOnInsert: {
        type: 'trade.updated',
        title: 'Trade reminder',
        message: `${me.name} reminds you. ${reminders[0]!.text}${more ? ` (and ${more} more)` : ''}`,
        tradeId: reminders[0]!.tradeId,
        players: [me.name],
        createdAt: new Date(),
      },
    },
    { upsert: true },
  )
  if (!written.upsertedCount) throw createError({ statusCode: 409, statusMessage: `${other.name} is offline and has your reminder of today already` })
  noteReminderSent(me)
  return { message: null }
})
