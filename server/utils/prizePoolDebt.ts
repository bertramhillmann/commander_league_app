import { Notification } from '../models/Notification'
import { Player } from '../models/Player'
import { PrizePoolItem } from '../models/PrizePoolItem'
import { Settings } from '../models/Settings'
import { toPublicSettings } from './leagueSettingsDocument'
import { connectToDatabase } from './mongoose'
import { flattenPlayerPurchases } from './purchases'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { getResolvedLeagueSettings, type ResolvedLeagueSettings } from '~/utils/leagueSettings'
import { dayOf, formatDay, relativeDay } from '~/utils/leagueTimeline'
import {
  formatEuro,
  loosterDebtBlock,
  loosterDebtMessage,
  prizePoolBalance,
  upcomingSeasonChange,
  type PrizePoolPurchase,
} from '~/utils/prizePoolDebt'
import { contributedEuroByPlayer } from '~/utils/prizePoolItems'

interface PrizePoolLedger {
  contributedEuro: number
  purchases: PrizePoolPurchase[]
}

/** Euro each player (by key) contributed to the prize pool. */
async function contributedByPlayer() {
  return contributedEuroByPlayer(await PrizePoolItem.find({}).select('playerName priceEuro shares').lean())
}

async function playerLedger(playerName: string): Promise<PrizePoolLedger> {
  const [player, contributed] = await Promise.all([
    Player.findOne({ name: playerName }).select('name purchases').lean(),
    contributedByPlayer(),
  ])
  return {
    contributedEuro: contributed.get(normalizeDeckIdentityKey(playerName)) ?? 0,
    purchases: player ? flattenPlayerPurchases(player.name, player.purchases ?? []) : [],
  }
}

/** A player's whole prize-pool balance in euro, whatever the season; below zero they owe it. */
export async function findPrizePoolBalance(playerName: string, settings: ResolvedLeagueSettings) {
  const { contributedEuro, purchases } = await playerLedger(playerName)
  return prizePoolBalance(contributedEuro, purchases, settings.shop.loosterPrizePoolShare)
}

/** Prize-pool debt from before the season change that holds a player's Loosters back; null when there is none. */
export async function findLoosterDebt(playerName: string, settingsDoc: unknown, now = Date.now()) {
  if (!settingsDoc) return null
  const settings = getResolvedLeagueSettings(toPublicSettings(settingsDoc as Parameters<typeof toPublicSettings>[0]))
  const { contributedEuro, purchases } = await playerLedger(playerName)
  return loosterDebtBlock(settings, now, contributedEuro, purchases)
}

/** Refuses a Looster to a player who still owes the prize pool for purchases from before the season change. */
export async function assertNoLoosterDebt(playerName: string, settingsDoc: unknown, own: boolean, now = Date.now()) {
  const block = await findLoosterDebt(playerName, settingsDoc, now)
  if (block) {
    throw createError({ statusCode: 400, statusMessage: loosterDebtMessage(block, own) })
  }
}

/**
 * In the week before a season change, gives every player who owes the prize pool a
 * missive each day: one per day, however often this runs (sourceEventId). Missives of
 * earlier days, and of a player who has since settled, are done with.
 */
export async function sendPrizePoolReminders(now = new Date()) {
  await connectToDatabase()
  const doc = await Settings.findOne({ key: 'league' }).lean()
  const settings = doc ? getResolvedLeagueSettings(toPublicSettings(doc)) : null
  const change = settings ? upcomingSeasonChange(settings, now.getTime()) : null

  const current: string[] = []
  if (settings && change) {
    const today = dayOf(now.getTime())
    const sourceEventId = (key: string) => `prize-pool:season:${change.season.index + 1}:${change.season.startDate}:${key}@${today}`
    // Dormant players are not in the current league: they buy no Loosters.
    const [players, contributed] = await Promise.all([
      Player.find({ dormant: { $ne: true } }).select('name nameKey purchases').lean(),
      contributedByPlayer(),
    ])
    const owing = players
      .filter((player) => player.nameKey)
      .map((player) => ({
        nameKey: player.nameKey,
        balanceEuro: prizePoolBalance(
          contributed.get(player.nameKey) ?? 0,
          flattenPlayerPurchases(player.name, player.purchases ?? []),
          settings.shop.loosterPrizePoolShare,
          change.season.startDate,
        ),
      }))
      .filter((player) => player.balanceEuro < 0)

    const startDay = formatDay(change.season.startDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    await Promise.all(owing.map(async ({ nameKey, balanceEuro }) => {
      const id = sourceEventId(nameKey)
      current.push(id)
      try {
        // The notifications plugin pushes each insert to the player's open sockets.
        await Notification.updateOne(
          { sourceEventId: id, recipientKey: nameKey },
          {
            $setOnInsert: {
              type: 'prize-pool.reminder',
              title: `Settle the prize pool: ${change.season.label} begins ${relativeDay(change.daysLeft)}`,
              message: `You owe the prize pool ${formatEuro(-balanceEuro)}. From ${startDay} on you can open no Loosters `
                + 'until your prize-pool balance is back at 0. Loosters bought before then count towards it too.',
              createdAt: now,
            },
          },
          { upsert: true },
        )
      } catch (error) {
        // Another app instance can write the same missive at the same time.
        if ((error as { code?: number }).code !== 11000) throw error
      }
    }))
  }

  await Notification.updateMany(
    { type: 'prize-pool.reminder', readAt: null, sourceEventId: { $nin: current } },
    { $set: { readAt: now } },
  )
}
