import type { H3Event } from 'h3'
import mongoose from 'mongoose'
import { GameNight, type IGameNight } from '../models/GameNight'
import { Notification } from '../models/Notification'
import { Player } from '../models/Player'
import { connectToDatabase } from './mongoose'
import type { PlayerSession } from './playerAuth'
import {
  attendeesByTime,
  registeredText,
  GAME_NIGHT_REMINDER_TIME,
  GAME_NIGHT_TITLE_MAX_LENGTH,
  gameNightTimeProblem,
  type GameNight as GameNightView,
} from '~/utils/gameNights'
import { formatDay } from '~/utils/leagueTimeline'
import { leagueDayOf, leagueMoment } from '~/utils/timeZone'

type GameNightRecord = IGameNight & { _id: unknown }

export function formatGameNight(record: GameNightRecord): GameNightView {
  const attendees = record.attendees.map(({ name, from }) => ({ name, from }))
  return {
    id: String(record._id),
    title: record.title,
    date: record.date,
    from: record.attendees.find((attendee) => attendee.nameKey === record.authorKey)?.from ?? attendees[0]?.from ?? '',
    author: record.author,
    attendees,
    createdAt: (record.createdAt ?? new Date()).toISOString(),
  }
}

export function gameNightIdParam(event: H3Event) {
  const id = (getRouterParam(event, 'id') ?? '').trim()
  if (!mongoose.isValidObjectId(id)) throw createError({ statusCode: 404, statusMessage: 'Game night not found' })
  return id
}

export function readGameNightTitle(value: unknown) {
  const title = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  if (!title) throw createError({ statusCode: 400, statusMessage: 'Give the game night a title' })
  if (title.length > GAME_NIGHT_TITLE_MAX_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: `The title is longer than ${GAME_NIGHT_TITLE_MAX_LENGTH} characters` })
  }
  return title
}

export function readGameNightTime(value: unknown) {
  const problem = gameNightTimeProblem(value)
  if (problem) throw createError({ statusCode: 400, statusMessage: problem })
  return value as string
}

/** Dormant players are not in the current league: they cannot propose or join game nights. */
export async function assertActivePlayer(session: PlayerSession) {
  await connectToDatabase()
  if (await Player.exists({ nameKey: session.userKey, dormant: true })) {
    throw createError({ statusCode: 403, statusMessage: 'You are not in the current league' })
  }
}

/** The sourceEventId of a game night's missive to its players (one per night and day). */
const reminderSource = (id: string, date: string) => `game-night:${id}@${date}`

/** Takes back the unread missives of a game night: all of them, or only one player's. */
export async function withdrawGameNightReminders(id: string, recipientKey?: string) {
  await Notification.updateMany(
    {
      type: 'game-night.reminder',
      readAt: null,
      sourceEventId: { $regex: `^game-night:${id}@` },
      ...(recipientKey ? { recipientKey } : {}),
    },
    { $set: { readAt: new Date() } },
  )
}

/**
 * Tells the proposer that `name` registered: once per player and game night (sourceEventId),
 * so withdrawing and registering again sends nothing new.
 */
export async function tellProposer(night: GameNightRecord, name: string, nameKey: string) {
  if (nameKey === night.authorKey) return
  const from = night.attendees.find((attendee) => attendee.nameKey === nameKey)?.from
  try {
    // The notifications plugin pushes it to the proposer's sockets and phones.
    await Notification.updateOne(
      { sourceEventId: `game-night-join:${String(night._id)}:${nameKey}`, recipientKey: night.authorKey },
      {
        $setOnInsert: {
          type: 'game-night.registered',
          title: `${name} joins your game night`,
          message: `${name} registered for “${night.title}” on ${formatDay(night.date, { weekday: 'long', day: 'numeric', month: 'long' })}${from ? ` from ${from}` : ''}. ${registeredText(night.attendees.length)} now.`,
          players: [name],
          createdAt: new Date(),
        },
      },
      { upsert: true },
    )
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error
  }
}

function reminderText(record: GameNightRecord, nameKey: string) {
  const own = record.attendees.find((attendee) => attendee.nameKey === nameKey)
  const others = attendeesByTime(record).filter((attendee) => attendee !== own)
  const list = others.map((attendee) => `${attendee.name} from ${attendee.from}`)
  return {
    title: `Game night today: ${record.title}`,
    message: [
      `You are registered${own ? ` from ${own.from}` : ''}.`,
      list.length ? `Also coming: ${list.join(', ')}.` : 'Nobody else has registered yet.',
      'Not an official league event.',
    ].join(' '),
    players: others.map((attendee) => attendee.name),
  }
}

/**
 * From GAME_NIGHT_REMINDER_TIME on (German time), every player registered for one of today's
 * game nights by then gets one missive about it, however often this runs. Who registers
 * later has just decided and gets none.
 */
export async function sendGameNightReminders(now = new Date()) {
  const today = leagueDayOf(now)
  const sendAt = leagueMoment(today, GAME_NIGHT_REMINDER_TIME)
  if (!(now.getTime() >= sendAt)) return

  await connectToDatabase()
  const nights = await GameNight.find({ date: today }).lean<GameNightRecord[]>()
  for (const night of nights) {
    const sourceEventId = reminderSource(String(night._id), night.date)
    const informed = new Set(await Notification.distinct('recipientKey', { sourceEventId }))
    const waiting = night.attendees.filter((attendee) => attendee.joinedAt.getTime() <= sendAt && !informed.has(attendee.nameKey))
    await Promise.all(waiting.map(async ({ nameKey }) => {
      try {
        // The notifications plugin pushes each insert to the player's sockets and phones.
        await Notification.updateOne(
          { sourceEventId, recipientKey: nameKey },
          { $setOnInsert: { type: 'game-night.reminder', ...reminderText(night, nameKey), createdAt: now } },
          { upsert: true },
        )
      } catch (error) {
        // Another app instance can write the same missive at the same time.
        if ((error as { code?: number }).code !== 11000) throw error
      }
    }))
  }
}
