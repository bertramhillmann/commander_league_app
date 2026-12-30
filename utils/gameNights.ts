import { daysBetween } from '~/utils/leagueTimeline'
import { isCalendarDay, isWallTime, leagueDayOf, leagueDayStart } from '~/utils/timeZone'

// Game night proposals: a player suggests a day to meet and play, others sign up with the
// time from which they can come. Not an official league event (pages/dates.vue shows them
// apart from drafts and seasons). Days and times are German (utils/timeZone).

export const GAME_NIGHT_TITLE_MAX_LENGTH = 80
/** How far ahead a game night can be proposed. */
export const GAME_NIGHT_MAX_DAYS_AHEAD = 90
/** Past game nights stay on the timeline this many days. */
export const GAME_NIGHT_KEEP_DAYS = 7
/** Registered players get a missive at this German time on the day itself. */
export const GAME_NIGHT_REMINDER_TIME = '11:00'

export interface GameNightAttendee {
  /** Internal player name. */
  name: string
  /** HH:MM (German time) from which they can play. */
  from: string
}

export interface GameNight {
  id: string
  title: string
  /** YYYY-MM-DD, German day. */
  date: string
  /** The proposer's own start time, HH:MM. */
  from: string
  /** Internal name of the player who proposed it; always among the attendees while it exists. */
  author: string
  /** In the order they signed up: the proposer first. */
  attendees: GameNightAttendee[]
  createdAt: string
}

/** "1 person registered", "3 people registered". */
export function registeredText(count: number) {
  return `${count} ${count === 1 ? 'person' : 'people'} registered`
}

/** Attendees by start time, then by when they signed up. */
export function attendeesByTime(night: Pick<GameNight, 'attendees'>) {
  return night.attendees
    .map((attendee, index) => ({ attendee, index }))
    .sort((left, right) => left.attendee.from.localeCompare(right.attendee.from) || left.index - right.index)
    .map(({ attendee }) => attendee)
}

/** Why a day cannot take a proposal (empty when it can). Only today and the coming GAME_NIGHT_MAX_DAYS_AHEAD days. */
export function gameNightDayProblem(day: unknown, now = Date.now()) {
  // leagueDayStart also turns away days that do not exist, such as 31 February.
  if (!isCalendarDay(day) || !Number.isFinite(leagueDayStart(day))) return 'Pick a day'
  const ahead = daysBetween(leagueDayOf(now), day)
  if (ahead < 0) return 'Pick today or a day to come'
  if (ahead > GAME_NIGHT_MAX_DAYS_AHEAD) return `Pick a day within the next ${GAME_NIGHT_MAX_DAYS_AHEAD} days`
  return ''
}

export function gameNightTimeProblem(time: unknown) {
  return isWallTime(time) ? '' : 'Pick a time (HH:MM)'
}

// ── Chat command ─────────────────────────────────────────────────────────────

export const GAME_NIGHT_COMMAND_USAGE = '@date: [dd.mm.yyyy] time'
const COMMAND_EXAMPLE = 'Write it like this: @date: [15.01.2027] 7 (7 is 19:00), a title after the time if you like'

/**
 * "@date: [15.01.2027] 7 Commander at mine" in the chat: a game night on that day. The time is
 * in the afternoon or evening, always: 7 is 19:00, 6:30 is 18:30, 12 is noon; 13 to 23 stay as
 * written. The title is optional ("Game night").
 */
export function parseGameNightCommand(rest: string, now = Date.now()): { date: string, from: string, title: string } | { error: string } {
  const match = /^\[\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s*\]\s*(\d{1,2})(?:[:.](\d{2}))?(?:\s*(?:pm|h|uhr)\b)?(?:\s+([\s\S]*))?$/i.exec(rest.trim())
  if (!match) return { error: COMMAND_EXAMPLE }
  const [, day, month, year, hourText, minuteText = '00', titleText = ''] = match
  const date = `${year}-${month!.padStart(2, '0')}-${day!.padStart(2, '0')}`
  const dayProblem = gameNightDayProblem(date, now)
  if (dayProblem) {
    const said = { 'Pick a day': `There is no ${day}.${month}.${year}`, 'Pick today or a day to come': `${day}.${month}.${year} is over` }
    return { error: said[dayProblem as keyof typeof said] ?? dayProblem }
  }

  const written = Number(hourText)
  const hour = written >= 1 && written <= 11 ? written + 12 : written
  const minute = Number(minuteText)
  if (hour < 12 || hour > 23 || minute > 59) return { error: `${hourText}${match[5] ? `:${minuteText}` : ''} is no time in the afternoon or evening. ${COMMAND_EXAMPLE}` }

  const title = titleText.replace(/\s+/g, ' ').trim() || 'Game night'
  if (title.length > GAME_NIGHT_TITLE_MAX_LENGTH) return { error: `The title is longer than ${GAME_NIGHT_TITLE_MAX_LENGTH} characters` }
  return { date, from: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, title }
}
