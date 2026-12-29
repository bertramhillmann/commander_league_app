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
import { dayOf, dueDateReminders, formatDay, relativeDay, seasonStartingOn, type DateReminder, type SeasonStart } from '~/utils/leagueTimeline'

const longDay = (day: string) => formatDay(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const games = (count: number) => `${count} game${count === 1 ? '' : 's'}`

/** Games per player (by key) dated in the season, whatever the pages show (demonstration mode). */
export async function countSeasonGames(season: LeagueSeasonRange) {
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
    ? `${games(missing)} missing: you have played ${played} of the ${SEASON_MINIMUM_GAMES} games ${season.label} needs, or your result for it is 0.`
    : `You have played ${games(played)}, so ${season.label} counts with your average (minimum ${SEASON_MINIMUM_GAMES}).`
  return {
    title: `${season.label} ends ${relativeDay(daysLeft)}`,
    message: `${standing} Its last day is ${longDay(season.endDate)}${lastSeason ? ', and the league ends with it' : ''}.`,
  }
}

/** "Season 2 starts today": "Season 1 is over. Season 2 runs until Sunday, 27 June 2027. Play at least 10 games …" */
function seasonStartText({ season, next, previous }: SeasonStart) {
  const runs = previous && !next
    ? `${season.label} is the league's last season and runs until ${longDay(season.endDate)}.`
    : `${season.label} runs until ${longDay(season.endDate)}.`
  const minimum = `Play at least ${SEASON_MINIMUM_GAMES} games in it, or your result for it is 0.`
  return previous
    ? { title: `${season.label} starts today`, message: `${previous.label} is over. ${runs} ${minimum}` }
    : { title: `The league begins: ${season.label} starts today`, message: `${runs} ${minimum}` }
}

/** Writes a missive once per player and event (sourceEventId), however often this runs. */
async function deliver(
  sourceEventId: string,
  type: 'date.reminder' | 'season.started',
  players: { nameKey?: string | null }[],
  text: (nameKey: string) => { title: string, message: string } | Promise<{ title: string, message: string }>,
  now: Date,
) {
  const informed = new Set(await Notification.distinct('recipientKey', { sourceEventId }))
  const waiting = players.filter((player): player is { nameKey: string } => !!player.nameKey && !informed.has(player.nameKey))
  await Promise.all(waiting.map(async ({ nameKey }) => {
    try {
      // The notifications plugin pushes each insert to the player's open sockets.
      await Notification.updateOne(
        { sourceEventId, recipientKey: nameKey },
        { $setOnInsert: { type, ...(await text(nameKey)), createdAt: now } },
        { upsert: true },
      )
    } catch (error) {
      // Another app instance can write the same missive at the same time.
      if ((error as { code?: number }).code !== 11000) throw error
    }
  }))
}

/**
 * Gives every player today's missives about draft events and season ends of the
 * coming week: one per event and day, however often this runs (sourceEventId).
 * Reminders of earlier days, and of dates that were moved or deleted, are done with.
 * On the first day of a season, every player is also told it has begun; that missive
 * stays until it is read. Days are German days (utils/timeZone).
 */
export async function sendDateReminders(now = new Date()) {
  await connectToDatabase()
  const doc = await Settings.findOne({ key: 'league' }).lean()
  const today = dayOf(now.getTime())
  const settings = doc ? getResolvedLeagueSettings(toPublicSettings(doc)) : null
  const reminders = settings ? dueDateReminders(settings, today) : []
  const seasonStart = settings ? seasonStartingOn(settings, today) : null

  const current: string[] = []
  // Dormant players are not in the current league: no draft or season missives for them.
  const players = reminders.length || seasonStart
    ? await Player.find({ dormant: { $ne: true } }).select('nameKey').lean()
    : []

  if (seasonStart) {
    const { season } = seasonStart
    // Once per season start, not per day: moving the start to another day tells players again.
    await deliver(`season-start:${season.index + 1}:${season.startDate}`, 'season.started', players, () => seasonStartText(seasonStart), now)
  }

  for (const reminder of reminders) {
    const subject = reminder.kind === 'draft'
      ? `draft:${reminder.draft.id}:${reminder.draft.kind}:${reminder.draft.set}:${reminder.draft.date}`
      : `season:${reminder.season.index + 1}:${reminder.season.endDate}`
    const sourceEventId = `date:${subject}@${today}`
    current.push(sourceEventId)

    // Counted only when someone still waits for today's reminder.
    let played: Promise<Map<string, number>> | undefined
    await deliver(sourceEventId, 'date.reminder', players, async (nameKey) => {
      if (reminder.kind === 'draft') return draftText(reminder)
      played ??= countSeasonGames(reminder.season)
      return seasonText(reminder, (await played).get(nameKey) ?? 0)
    }, now)
  }

  await Notification.updateMany(
    { type: 'date.reminder', readAt: null, sourceEventId: { $nin: current } },
    { $set: { readAt: now } },
  )
}
