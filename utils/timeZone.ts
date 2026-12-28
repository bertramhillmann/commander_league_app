/**
 * The league plays in Germany, so its days run from midnight to midnight German time
 * (Europe/Berlin: CET in winter, CEST in summer). A game belongs to the day, season and
 * league year in which it started, in German time.
 *
 * The database keeps moments as MongoDB always does (UTC instants, unambiguous whatever the
 * zone of the server or the device). Everything that turns a moment into a day, or a day
 * into a moment, goes through here instead of using UTC or the zone of the machine.
 *
 * Calendar days are written YYYY-MM-DD and wall-clock times HH:MM.
 */
export const LEAGUE_TIME_ZONE = 'Europe/Berlin'

const DAY_MS = 86_400_000
const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/

const wallClockFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: LEAGUE_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

const pad = (value: number) => String(value).padStart(2, '0')

function toTime(value: number | string | Date) {
  return value instanceof Date ? value.getTime() : typeof value === 'number' ? value : new Date(value).getTime()
}

/** What a clock in Germany shows at this moment. */
function wallClock(time: number) {
  const parts: Record<string, number> = {}
  for (const part of wallClockFormat.formatToParts(time)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value)
  }
  return {
    year: parts.year!,
    month: parts.month!,
    day: parts.day!,
    // Some engines write midnight as 24 even with h23.
    hour: parts.hour! % 24,
    minute: parts.minute!,
    second: parts.second!,
  }
}

/** How far German time is ahead of UTC at this moment: 1 hour in winter, 2 in summer. */
function offsetAt(time: number) {
  const clock = wallClock(time)
  const asUtc = Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second)
  return asUtc - Math.floor(time / 1000) * 1000
}

export function isCalendarDay(value: unknown): value is string {
  return typeof value === 'string' && DAY_PATTERN.test(value)
}

export function isWallTime(value: unknown): value is string {
  return typeof value === 'string' && TIME_PATTERN.test(value)
}

/** The German calendar day of a moment, YYYY-MM-DD; '' for an invalid date. */
export function leagueDayOf(value: number | string | Date): string {
  const time = toTime(value)
  if (!Number.isFinite(time)) return ''
  const clock = wallClock(time)
  return `${clock.year}-${pad(clock.month)}-${pad(clock.day)}`
}

/** The German year of a moment; null for an invalid date. */
export function leagueYearOf(value: number | string | Date): number | null {
  const time = toTime(value)
  return Number.isFinite(time) ? wallClock(time).year : null
}

/** The German wall-clock time of a moment, HH:MM; '' for an invalid date. */
export function leagueTimeOf(value: number | string | Date): string {
  const time = toTime(value)
  if (!Number.isFinite(time)) return ''
  const clock = wallClock(time)
  return `${pad(clock.hour)}:${pad(clock.minute)}`
}

/**
 * The moment a clock in Germany shows `time` on `day`; NaN when either is malformed.
 * Midnight always exists in Germany (the clocks change at 2 and 3 am).
 */
export function leagueMoment(day: string, time = '00:00'): number {
  const date = DAY_PATTERN.exec(day)
  const clock = TIME_PATTERN.exec(time)
  if (!date || !clock) return Number.NaN
  const asUtc = Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3]), Number(clock[1]), Number(clock[2]))
  // Rejects days that do not exist, such as 2027-02-30.
  if (!Number.isFinite(asUtc) || new Date(asUtc).toISOString().slice(0, 10) !== day) return Number.NaN
  // Two passes: the offset just before a change of the clocks can differ from the one after.
  const first = asUtc - offsetAt(asUtc)
  return asUtc - offsetAt(first)
}

/** The moment a German calendar day begins (midnight German time). */
export function leagueDayStart(day: string): number {
  return leagueMoment(day)
}

/** The last millisecond of a German calendar day. */
export function leagueDayEnd(day: string): number {
  return leagueDayStart(shiftDay(day, 1)) - 1
}

/** The calendar day `days` after (or before, when negative) `day`. */
export function shiftDay(day: string, days: number): string {
  const time = Date.parse(`${day}T00:00:00Z`)
  return Number.isFinite(time) ? new Date(time + days * DAY_MS).toISOString().slice(0, 10) : ''
}

/** Today in Germany, YYYY-MM-DD. */
export function leagueToday(now = Date.now()) {
  return leagueDayOf(now)
}

/**
 * When a game started, from what an admin entered: a calendar day with a German wall-clock
 * time ("2027-03-05" and "21:30"), or a full ISO moment. A day without a time falls back to
 * `fallbackTime`. Null when nothing usable was given.
 */
export function parseGameStart(date: unknown, time: unknown, fallbackTime = '12:00'): Date | null {
  if (isCalendarDay(date)) {
    const moment = leagueMoment(date, isWallTime(time) ? time : fallbackTime)
    return Number.isFinite(moment) ? new Date(moment) : null
  }
  if (typeof date !== 'string' || !date.trim()) return null
  const moment = new Date(date)
  return Number.isNaN(moment.getTime()) ? null : moment
}
