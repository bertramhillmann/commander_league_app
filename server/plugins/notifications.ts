import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import mongoose from 'mongoose'
import type { ChangeStream, Db, Document, ResumeToken, Timestamp } from 'mongodb'
import { Notification, type INotification } from '../models/Notification'
import { connectToDatabase } from '../utils/mongoose'
import { formatNotification } from '../utils/notifications'
import { announcePlacementChanges } from '../utils/placementChanges'
import { pushMissive } from '../utils/push'
import { publishToAll, publishToPlayer } from '../utils/realtime'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { LeagueTopic } from '~/utils/realtime'

const PLACEMENT_SETTLE_MS = 20_000

type Checkpoint = { _id: string, startAt: Timestamp, token?: ResumeToken }

async function clusterTime(db: Db): Promise<Timestamp> {
  const result = await db.command({ hello: 1 })
  return result.$clusterTime.clusterTime
}

/** Title and message for the other player, from the trade's lastEvent (see models/Trade). */
function describeTradeEvent(lastEvent: unknown, counterpart: string): { title: string, message: string } | null {
  if (!lastEvent || typeof lastEvent !== 'object') return null
  const { kind, actor, detail } = lastEvent as { kind?: string, actor?: string, detail?: string }
  const who = actor || counterpart
  const excerpt = detail && detail.length > 90 ? detail.slice(0, 89) + '…' : detail
  switch (kind) {
    case 'created': return { title: 'New trade request', message: `${who} asks you for ${detail ?? 'a card'}.` }
    case 'card-added': return { title: 'Card requested', message: `${who} added ${detail ?? 'a card'} to your trade.` }
    case 'offered': return { title: 'New trade offer', message: `${who} offers you ${detail ?? 'a card'}.` }
    case 'card-offered': return { title: 'Card offered', message: `${who} offers you ${detail ?? 'a card'} in your trade.` }
    case 'card-removed': return { title: 'Card taken out', message: `${who} took ${detail ?? 'a card'} out of your trade.` }
    case 'points-offered': return { title: 'L-Points offered', message: `${who} offers you ${detail ?? 'L-Points'} in your trade.` }
    case 'points-removed': return { title: 'L-Points taken out', message: `${who} took ${detail ?? 'the L-Points'} out of your trade.` }
    case 'comment': return { title: `${who} commented`, message: excerpt ? `“${excerpt}”` : 'New comment on your trade.' }
    case 'confirmed': return { title: `${who} accepted the conditions`, message: `${who} confirmed your trade. Confirm it too to complete it.` }
    case 'unconfirmed': return { title: 'Confirmation withdrawn', message: `${who} withdrew their confirmation.` }
    case 'completed': return { title: 'Trade completed', message: `Your trade with ${counterpart} is done: everything in it changed hands.` }
    case 'paper': return {
      title: 'Cards handed over',
      message: `${who} handed you ${detail ?? 'cards'} in person, now in your cardpool. Gave something back? Scan it today with Paper Trade Cards.`,
    }
    case 'paper-matched': return {
      title: 'Paper Trade completed',
      message: `${who} handed you ${detail ?? 'cards'} in person. Together with your cards of today it is one Paper Trade.`,
    }
    case 'exchanged': return {
      title: 'Cards on their way',
      message: `${who} handed over or sent you ${detail ?? 'their cards'} from your trade.`,
    }
    case 'cancelled': return { title: 'Trade cancelled', message: `${who} called off your trade.` }
    default: return null
  }
}

async function notifyTrade(change: {
  _id: ResumeToken
  operationType: string
  fullDocument?: Document | null
  updateDescription?: { updatedFields?: Document }
}) {
  const trade = change.fullDocument
  if (!trade || typeof trade.requester !== 'string' || typeof trade.owner !== 'string') return

  // Describe the event this change wrote, not whatever the looked-up document
  // shows by now: a later write (e.g. settling the trade) may already be in it.
  const lastEvent = change.operationType === 'update'
    ? change.updateDescription?.updatedFields?.lastEvent
    : trade.lastEvent
  // Updates that record no event (e.g. a confirmation taken back after a failed settlement) aren't news.
  if (!lastEvent) return
  // The confirmation that completes a trade is announced by the completion itself.
  if (lastEvent.kind === 'confirmed' && (trade.status !== 'open' || (trade.requesterConfirmed && trade.ownerConfirmed))) return

  // Also the first news of a trade opened empty (api/trades/empty): created and offered only ever start a trade.
  const created = change.operationType === 'insert' || lastEvent.kind === 'created' || lastEvent.kind === 'offered'
  const sourceEventId = 'trade:' + createHash('sha256').update(JSON.stringify(change._id)).digest('hex')
  const recipients = [
    { key: normalizeDeckIdentityKey(trade.requesterKey || trade.requester), counterpart: trade.owner },
    { key: normalizeDeckIdentityKey(trade.ownerKey || trade.owner), counterpart: trade.requester },
  ]
  // The player who made the change knows about it already.
  const actorKey = typeof lastEvent.actorKey === 'string' ? lastEvent.actorKey : ''
  await Promise.all(recipients.filter(({ key }) => key && key !== actorKey).map(async ({ key, counterpart }) => {
    const text = describeTradeEvent(lastEvent, counterpart)
    try {
      await Notification.updateOne({ sourceEventId, recipientKey: key }, {
        $setOnInsert: {
          type: created ? 'trade.created' : 'trade.updated',
          title: text?.title ?? (created ? 'New trade' : 'Trade updated'),
          message: text?.message ?? (created ? `A trade with ${counterpart} was opened.` : `Your trade with ${counterpart} changed.`),
          tradeId: trade._id.toString(),
          // The text keeps internal names; clients show display names for these.
          players: [...new Set([lastEvent.actor, trade.requester, trade.owner].filter(name => typeof name === 'string' && name))],
          createdAt: new Date(),
        },
      }, { upsert: true })
    } catch (error) {
      // Another app instance can insert the same alert as it processes the stream.
      if ((error as { code?: number }).code !== 11000) throw error
    }
  }))
}

export default defineNitroPlugin(nitro => {
  const controller = new AbortController()
  const streams = new Set<ChangeStream>()

  async function watchTrades(db: Db) {
    const checkpoints = db.collection<Checkpoint>('notificationcheckpoints')
    const initial = await checkpoints.findOne({ _id: 'trades' })
      ?? await checkpoints.findOneAndUpdate(
        { _id: 'trades' },
        { $setOnInsert: { startAt: await clusterTime(db) } },
        { upsert: true, returnDocument: 'after' },
      )
    if (!initial) throw new Error('Trade checkpoint unavailable')

    let previous = initial.token
    const stream = db.collection('trades').watch([
      { $match: { operationType: { $in: ['insert', 'update', 'replace'] } } },
    ], {
      fullDocument: 'updateLookup',
      maxAwaitTimeMS: 2000,
      ...(previous ? { resumeAfter: previous } : { startAtOperationTime: initial.startAt }),
    })
    streams.add(stream)
    try {
      let lastCheckpoint = 0
      while (!controller.signal.aborted) {
        const change = await stream.tryNext()
        if (controller.signal.aborted) break
        if (change && 'fullDocument' in change) await notifyTrade(change)
        // Advance the resume position on idle streams, too, before it ages out of the oplog.
        const token = change?._id ?? stream.resumeToken
        if (!token || (!change && Date.now() - lastCheckpoint < 30_000)) continue
        const result = await checkpoints.updateOne(
          { _id: 'trades', token: previous ?? { $exists: false } },
          { $set: { token } },
        )
        // A different instance advanced the checkpoint. Reopen from its token.
        if (!result.matchedCount) break
        previous = token
        lastCheckpoint = Date.now()
      }
    } finally {
      streams.delete(stream)
      await stream.close()
    }
  }

  async function watchNotifications(db: Db) {
    const startAtOperationTime = await clusterTime(db)
    const stream = db.collection<INotification & { _id: mongoose.Types.ObjectId }>('notifications').watch([{ $match: { operationType: 'insert' } }], { startAtOperationTime })
    streams.add(stream)
    try {
      for await (const change of stream) {
        if (controller.signal.aborted) break
        if (change.operationType !== 'insert') continue
        const notification = change.fullDocument
        publishToPlayer(notification.recipientKey, {
          version: 1,
          type: 'notification.created',
          data: formatNotification(notification),
        })
        // To their phone too, without holding up the next missive.
        void pushMissive(notification).catch((error) => console.warn('[Push] Could not send a missive', (error as Error)?.message))
      }
    } finally {
      streams.delete(stream)
      await stream.close()
    }
  }

  // Every instance tells its own connections when a cardpool changes, whatever
  // changed it (a completed trade, an import, a looster), so open views reload.
  async function watchCardpools(db: Db) {
    const startAtOperationTime = await clusterTime(db)
    const stream = db.collection('cardpools').watch([
      { $match: { operationType: { $in: ['insert', 'update', 'replace'] } } },
      { $project: { 'fullDocument.playerNameKey': 1 } },
    ], { fullDocument: 'updateLookup', startAtOperationTime })
    streams.add(stream)
    try {
      for await (const change of stream) {
        if (controller.signal.aborted) break
        const playerKey = (change as { fullDocument?: { playerNameKey?: unknown } }).fullDocument?.playerNameKey
        if (typeof playerKey !== 'string' || !playerKey) continue
        publishToAll({ version: 1, type: 'cardpool.changed', data: { playerKey } })
      }
    } finally {
      streams.delete(stream)
      await stream.close()
    }
  }

  // Every instance tells its own connections when games, paper games waiting for approval, the
  // league's settings or game nights change, whoever changed them, so open pages reload them.
  // A burst (an admin entering several games, a transaction) goes out as one event per topic.
  const LEAGUE_COLLECTIONS: Record<string, LeagueTopic> = {
    games: 'games',
    pendingGames: 'pending-games',
    settings: 'settings',
    gameNights: 'game-nights',
  }
  const LEAGUE_SETTLE_MS = 400
  const leagueTimers = new Map<LeagueTopic, ReturnType<typeof setTimeout>>()
  function announceLeagueChange(topic: LeagueTopic) {
    if (leagueTimers.has(topic)) return
    const timer = setTimeout(() => {
      leagueTimers.delete(topic)
      publishToAll({ version: 1, type: 'league.changed', data: { topic } })
    }, LEAGUE_SETTLE_MS)
    timer.unref()
    leagueTimers.set(topic, timer)
  }

  async function watchLeagueData(db: Db) {
    const startAtOperationTime = await clusterTime(db)
    const stream = db.watch([
      { $match: { 'ns.coll': { $in: Object.keys(LEAGUE_COLLECTIONS) }, operationType: { $in: ['insert', 'update', 'replace', 'delete'] } } },
      { $project: { ns: 1 } },
    ], { startAtOperationTime })
    streams.add(stream)
    try {
      for await (const change of stream) {
        if (controller.signal.aborted) break
        const topic = LEAGUE_COLLECTIONS[(change as { ns?: { coll?: string } }).ns?.coll ?? '']
        if (topic) announceLeagueChange(topic)
      }
    } finally {
      streams.delete(stream)
      await stream.close()
    }
  }

  // Players hear about a new place in the standings once the games have settled:
  // an admin often enters or corrects several in a row.
  let placementTimer: ReturnType<typeof setTimeout> | undefined
  let placementCheck: Promise<void> = Promise.resolve()
  function checkPlacements(wait: number) {
    clearTimeout(placementTimer)
    placementTimer = setTimeout(() => {
      placementCheck = placementCheck
        .then(announcePlacementChanges)
        .catch((error) => console.warn('[Notifications] Could not compare the standings', (error as Error)?.message))
    }, wait)
    placementTimer.unref()
  }

  async function watchGames(db: Db) {
    const startAtOperationTime = await clusterTime(db)
    const stream = db.collection('games').watch([
      { $match: { operationType: { $in: ['insert', 'update', 'replace', 'delete'] } } },
      { $project: { operationType: 1 } },
    ], { startAtOperationTime })
    streams.add(stream)
    // Also what changed while nobody was watching.
    checkPlacements(0)
    try {
      for await (const _ of stream) {
        if (controller.signal.aborted) break
        checkPlacements(PLACEMENT_SETTLE_MS)
      }
    } finally {
      streams.delete(stream)
      await stream.close()
    }
  }

  async function run(watch: (db: Db) => Promise<void>) {
    while (!controller.signal.aborted) {
      try {
        await connectToDatabase()
        await Notification.init()
        if (!controller.signal.aborted) await watch(mongoose.connection.db!)
      } catch (error) {
        if (!controller.signal.aborted) console.warn('[Notifications] Change stream interrupted', (error as Error).message)
      }
      await delay(2000, undefined, { signal: controller.signal, ref: false }).catch(() => {})
    }
  }

  const notificationLoop = run(watchNotifications)
  const tradeLoop = run(watchTrades)
  const cardpoolLoop = run(watchCardpools)
  const leagueLoop = run(watchLeagueData)
  // Not in development: its scoring code may differ from the site's on the same database.
  const gameLoop = import.meta.dev ? undefined : run(watchGames)
  nitro.hooks.hook('close', async () => {
    controller.abort()
    clearTimeout(placementTimer)
    for (const timer of leagueTimers.values()) clearTimeout(timer)
    await Promise.allSettled([...streams].map(stream => stream.close()))
    await Promise.allSettled([notificationLoop, tradeLoop, cardpoolLoop, leagueLoop, gameLoop, placementCheck])
  })
})

