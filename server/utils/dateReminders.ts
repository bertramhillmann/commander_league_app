import { Game } from '../models/Game'
import { Notification } from '../models/Notification'
import { Player } from '../models/Player'
import { Settings } from '../models/Settings'
import { filterGamesToScope } from './leagueGames'
import { toPublicSettings } from './leagueSettingsDocument'
import { connectToDatabase } from './mongoose'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { draftKindLabel } from '~/utils/leagueEvents'
import { getResolvedLeagueSettings, SEASON_MINIMUM_GAMES, type LeagueSeasonRange } from '~/utils/leagueSettings'
import { dayOf, dueDateReminders, formatDay, relativeDay, type DateReminder } from '~/utils/leagueTimeline'

const longDay = (day: string) => formatDay(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const games = (count: number) => `${count} game${count === 1 ? '' : 's'}`

/** Games per player (by key) dated in the season, whatever the pages show (demonstration mode). */
async function countSeasonGames(season: LeagueSeasonRange) {
  const played = await Game.find({ hidden: { $ne: true } }).select('date players.name').lean()
  const counts = new Map<string, number>()
  for (const game of filterGamesToScope(played, { kind: 'window', startMs: season.startMs, endMs: season.endMs })) {
    for (const key of new Set((game.players ?? []).map((player) => normalizeDeckIdentityKey(player.name)))) {
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  return counts
}

function draftText({ draft, daysLeft }: Extract<DateReminder, { kind: 'draft' }>) {
  const set = draft.setName || draft.set.toUpperCase()
  const verb = draft.kind === 'sealed' ? 'We play sealed' : 'We draft'
  return {
    title: `${draftKindLabel(draft.kind)} ${relativeDay(daysLeft)}${set ? `: ${set}` : ''}`,
    message: `${verb}${set ? `${draft.kind === 'sealed' ? ' with' : ''} ${set}` : ''} on ${longDay(draft.date)}.`,
  }
}

function seasonText({ season, lastSeason, daysLeft }: Extract<DateReminder, { kind: 'season' }>, played: number) {
  const missing = Math.max(0, SEASON_MINIMUM_GAMES - played)
  const standing = missing
    ? `${games(missing)} missing: you have played ${played} of the ${SEASON_MINIMUM_GAMES} games ${season.label} needs to count.`
    : `You have played ${games(played)}, so ${season.label} counts (minimum ${SEASON_MINIMUM_GAMES}).`
  return {
    title: `${season.label} ends ${relativeDay(daysLeft)}`,
    message: `${standing} Its last day is ${longDay(season.endDate)}${lastSeason ? ', and the league ends with it' : ''}.`,
  }
}

/**
 * Gives every player today's missives about draft events and season ends of the
 * coming week: one per event and day, however often this runs (sourceEventId).
 * Reminders of earlier days, and of dates that were moved or deleted, are done with.
 */
export async function sendDateReminders(now = new Date()) {
  await connectToDatabase()
  const doc = await Settings.findOne({ key: 'league' }).lean()
  const today = dayOf(now.getTime())
  const reminders = doc ? dueDateReminders(getResolvedLeagueSettings(toPublicSettings(doc)), today) : []

  const current: string[] = []
  // Dormant players are not in the current league: no draft or season reminders for them.
  const players = reminders.length ? await Player.find({ dormant: { $ne: true } }).select('nameKey').lean() : []
  for (const reminder of reminders) {
    const subject = reminder.kind === 'draft'
      ? `draft:${reminder.draft.id}:${reminder.draft.kind}:${reminder.draft.set}:${reminder.draft.date}`
      : `season:${reminder.season.index + 1}:${reminder.season.endDate}`
    const sourceEventId = `date:${subject}@${today}`
    current.push(sourceEventId)

    const informed = new Set(await Notification.distinct('recipientKey', { sourceEventId }))
    const waiting = players.filter((player) => player.nameKey && !informed.has(player.nameKey))
    if (!waiting.length) continue
    const played = reminder.kind === 'season' ? await countSeasonGames(reminder.season) : null
    await Promise.all(waiting.map(async ({ nameKey }) => {
      const text = reminder.kind === 'draft' ? draftText(reminder) : seasonText(reminder, played!.get(nameKey) ?? 0)
      try {
        // The notifications plugin pushes each insert to the player's open sockets.
        await Notification.updateOne(
          { sourceEventId, recipientKey: nameKey },
          { $setOnInsert: { type: 'date.reminder', ...text, createdAt: now } },
          { upsert: true },
        )
      } catch (error) {
        // Another app instance can write the same missive at the same time.
        if ((error as { code?: number }).code !== 11000) throw error
      }
    }))
  }

  await Notification.updateMany(
    { type: 'date.reminder', readAt: null, sourceEventId: { $nin: current } },
    { $set: { readAt: now } },
  )
}
