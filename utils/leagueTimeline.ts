import type { GameNight } from '~/utils/gameNights'
import { draftKindLabel, type DraftEvent, type FreeDate } from '~/utils/leagueEvents'
import {
  buildLeagueSeasonRanges,
  hasActiveSeasons,
  type LeagueSeasonRange,
  type ResolvedLeagueSettings,
} from '~/utils/leagueSettings'
import { leagueDayEnd, leagueDayOf, leagueDayStart } from '~/utils/timeZone'

// The league's calendar: how far the league and its season are, the entries of the
// timeline (/dates), and which events players are reminded of. Days begin at
// midnight German time, like the seasons (utils/timeZone).

const DAY_MS = 86_400_000

type CalendarSettings = Pick<ResolvedLeagueSettings, 'seasons' | 'dates'> & Partial<Pick<ResolvedLeagueSettings, 'joining'>>

/** A calendar day as a number for day arithmetic (UTC midnight): not the moment the day begins, see `dayStartMs`. */
export const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`)
/** The moment a day begins: midnight German time. */
export const dayStartMs = leagueDayStart
/** The day (German time) a moment falls on. */
export const dayOf = (time: number) => leagueDayOf(time)
export const daysBetween = (from: string, to: string) => Math.round((dayMs(to) - dayMs(from)) / DAY_MS)

/** "today", "tomorrow", "in 5 days", "yesterday", "5 days ago". */
export function relativeDay(days: number) {
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days === -1) return 'yesterday'
  return days > 0 ? `in ${days} days` : `${-days} days ago`
}

// Fixed locale and time zone: the server, the browser and the missives write the same.
export function formatDay(day: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Date(dayMs(day)).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' })
}

/** "11 Jan – 2 Apr 2027"; the year twice only when it differs. */
export function formatDayRange(start: string, end: string) {
  if (!end || start === end) return formatDay(start)
  const sameYear = start.slice(0, 4) === end.slice(0, 4)
  return `${formatDay(start, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })} – ${formatDay(end)}`
}

// ── Joining ──────────────────────────────────────────────────────────────────

/**
 * How long new players have to join (play their first counting game, see
 * DEFAULT_FIRST_GAME_UNTIL): "212 days for new players to join" before the league begins,
 * "40 days left for new players to join" while it runs. Days are counted with the first and
 * the last one. Empty without a deadline.
 */
export function joinWindowText(settings: CalendarSettings, now: number) {
  const until = settings.joining?.firstGameUntil
  if (!until) return ''
  const today = dayOf(now)
  if (until < today) return `New players could join until ${formatDay(until)}`
  const start = settings.seasons.leagueStartDate
  if (start && today < start) {
    const days = Math.max(0, daysBetween(start, until) + 1)
    return `${days} day${days === 1 ? '' : 's'} for new players to join`
  }
  const left = daysBetween(today, until) + 1
  return left === 1 ? 'Last day for new players to join' : `${left} days left for new players to join`
}

// ── Progress ─────────────────────────────────────────────────────────────────

/** Something on a progress bar worth a mark: a season starting, a draft, the last day to join. `at` is 0–1. */
export interface ProgressMark {
  at: number
  kind: 'season' | 'draft' | 'deadline'
  label: string
}

export interface LeagueProgressSpan {
  key: 'league' | 'season'
  label: string
  startDate: string
  endDate: string
  /** Share of the time that has passed, 0–1. */
  progress: number
  state: 'upcoming' | 'running' | 'over'
  /** "Begins in 27 days", "82 days left", "Last day", "Completed". */
  status: string
  marks: ProgressMark[]
}

function progressSpan(key: LeagueProgressSpan['key'], label: string, startDate: string, endDate: string, now: number): LeagueProgressSpan {
  const start = dayStartMs(startDate)
  const end = leagueDayEnd(endDate) + 1
  const state = now < start ? 'upcoming' : now < end ? 'running' : 'over'
  const left = daysBetween(dayOf(now), endDate)
  return {
    key,
    label,
    startDate,
    endDate,
    progress: Math.min(1, Math.max(0, (now - start) / (end - start))),
    state,
    status: state === 'upcoming'
      ? `Begins ${relativeDay(daysBetween(dayOf(now), startDate))}`
      : state === 'over' ? 'Completed' : left === 0 ? 'Last day' : `${left} day${left === 1 ? '' : 's'} left`,
    marks: [],
  }
}

export function activeSeasonRanges(settings: Pick<ResolvedLeagueSettings, 'seasons'>): LeagueSeasonRange[] {
  return hasActiveSeasons(settings.seasons) ? buildLeagueSeasonRanges(settings.seasons) : []
}

/** The whole league and its season (the running one, else the next, else the last). Empty without league dates. */
export function buildLeagueProgress(settings: CalendarSettings, now: number): LeagueProgressSpan[] {
  const { leagueStartDate, leagueEndDate } = settings.seasons
  if (!leagueStartDate || !leagueEndDate || leagueEndDate < leagueStartDate) return []

  const seasons = activeSeasonRanges(settings)
  const league = progressSpan('league', 'The whole league', leagueStartDate, leagueEndDate, now)
  const season = seasons.find((entry) => now <= entry.endMs) ?? seasons.at(-1)
  const spans = [league, ...(season ? [progressSpan('season', season.label, season.startDate, season.endDate, now)] : [])]

  for (const span of spans) {
    const start = dayMs(span.startDate)
    const length = dayMs(span.endDate) + DAY_MS - start
    const marks: ProgressMark[] = settings.dates.drafts
      .filter((draft) => draft.date >= span.startDate && draft.date <= span.endDate)
      .map((draft) => ({
        at: (dayMs(draft.date) + DAY_MS / 2 - start) / length,
        kind: 'draft' as const,
        label: `${draftTitle(draft)} · ${formatDay(draft.date)}`,
      }))
    const until = settings.joining?.firstGameUntil
    if (until && until >= span.startDate && until <= span.endDate) {
      // At the end of the day: games on it still count.
      marks.push({
        at: (dayMs(until) + DAY_MS - start) / length,
        kind: 'deadline',
        label: `First game until ${formatDay(until)} · ${joinWindowText(settings, now)}`,
      })
    }
    if (span.key === 'league') {
      marks.push(...seasons
        .filter((entry) => entry.startDate > span.startDate)
        .map((entry) => ({ at: (dayMs(entry.startDate) - start) / length, kind: 'season' as const, label: `${entry.label} · ${formatDay(entry.startDate)}` })))
    }
    span.marks = marks.sort((left, right) => left.at - right.at)
  }
  return spans
}

// ── Timeline ─────────────────────────────────────────────────────────────────

export function draftTitle(draft: DraftEvent) {
  const set = draft.setName || draft.set.toUpperCase()
  return set ? `${draftKindLabel(draft.kind)}: ${set}` : draftKindLabel(draft.kind)
}

interface TimelineEntryBase {
  id: string
  date: string
  /** Over, on today, or still to come. */
  state: 'past' | 'today' | 'upcoming'
  /** Days from today to its first day. */
  days: number
}

export type TimelineEntry = TimelineEntryBase & (
  | { kind: 'today' }
  /** The league or a season begins or ends; `range` on beginnings: how long it runs. */
  | { kind: 'start' | 'end', title: string, range?: { startDate: string, endDate: string } }
  | { kind: 'draft', draft: DraftEvent, number: number }
  | { kind: 'free', event: FreeDate }
  /** The last day new players can play their first counting game; `hint`: how long they have. */
  | { kind: 'deadline', title: string, hint: string }
  /** A game night a player proposed: not an official event (utils/gameNights). */
  | { kind: 'game-night', night: GameNight }
)

const KIND_ORDER: Record<TimelineEntry['kind'], number> = { start: 0, today: 1, draft: 2, free: 3, 'game-night': 4, deadline: 5, end: 6 }

/** Every dated entry in order, with today between them. Undated drafts are left out. */
export function buildLeagueTimeline(settings: CalendarSettings, now: number, gameNights: readonly GameNight[] = []): TimelineEntry[] {
  const today = dayOf(now)
  const base = (id: string, date: string, lastDay = date): TimelineEntryBase => ({
    id,
    date,
    days: daysBetween(today, date),
    state: lastDay < today ? 'past' : date <= today ? 'today' : 'upcoming',
  })

  const entries: TimelineEntry[] = []
  const { leagueStartDate, leagueEndDate } = settings.seasons
  const seasons = activeSeasonRanges(settings)
  for (const season of seasons) {
    const range = { startDate: season.startDate, endDate: season.endDate }
    entries.push({ ...base(`season-start-${season.index}`, season.startDate), kind: 'start', title: `${season.label} begins`, range })
    const last = season.index === seasons.length - 1
    entries.push({
      ...base(`season-end-${season.index}`, season.endDate),
      kind: 'end',
      title: last ? `${season.label} and the league end` : `${season.label} ends`,
    })
  }
  if (leagueStartDate && seasons[0]?.startDate !== leagueStartDate) {
    entries.push({
      ...base('league-start', leagueStartDate),
      kind: 'start',
      title: 'The league begins',
      ...(leagueEndDate ? { range: { startDate: leagueStartDate, endDate: leagueEndDate } } : {}),
    })
  }
  if (leagueEndDate && !seasons.length) {
    entries.push({ ...base('league-end', leagueEndDate), kind: 'end', title: 'The league ends' })
  }
  settings.dates.drafts.forEach((draft, index) => {
    if (draft.date) entries.push({ ...base(`draft-${draft.id || index}`, draft.date), kind: 'draft', draft, number: index + 1 })
  })
  settings.dates.freeDates.forEach((event, index) => {
    entries.push({ ...base(`free-${event.id || index}`, event.date, event.endDate || event.date), kind: 'free', event })
  })
  for (const night of gameNights) {
    entries.push({ ...base(`game-night-${night.id}`, night.date), kind: 'game-night', night })
  }
  const until = settings.joining?.firstGameUntil
  if (until) {
    entries.push({ ...base('first-game-until', until), kind: 'deadline', title: 'Last day for new players', hint: joinWindowText(settings, now) })
  }
  if (entries.length) entries.push({ ...base('today', today), kind: 'today' })

  return entries.sort((left, right) => left.date.localeCompare(right.date) || KIND_ORDER[left.kind] - KIND_ORDER[right.kind])
}

// ── Reminders ────────────────────────────────────────────────────────────────

/** Players get a missive every day from a week before an event up to its day. */
export const REMINDER_DAYS = 7

export type DateReminder =
  | { kind: 'draft', draft: DraftEvent, daysLeft: number }
  | { kind: 'season', season: LeagueSeasonRange, lastSeason: boolean, daysLeft: number }

export interface SeasonStart {
  season: LeagueSeasonRange
  /** The season after it, if any; null on the league's last season. */
  next: LeagueSeasonRange | null
  /** The season before it ended yesterday; null on the first season (the league begins). */
  previous: LeagueSeasonRange | null
}

/** The season that begins on this day (German time), if one does. */
export function seasonStartingOn(settings: Pick<ResolvedLeagueSettings, 'seasons'>, today: string): SeasonStart | null {
  const seasons = activeSeasonRanges(settings)
  const index = seasons.findIndex((season) => season.startDate === today)
  if (index < 0) return null
  return { season: seasons[index]!, next: seasons[index + 1] ?? null, previous: seasons[index - 1] ?? null }
}

/** What players are reminded of on this day: drafts and ends of running seasons within a week. */
export function dueDateReminders(settings: CalendarSettings, today: string): DateReminder[] {
  const due = (day: string) => {
    const daysLeft = daysBetween(today, day)
    return daysLeft >= 0 && daysLeft <= REMINDER_DAYS ? daysLeft : null
  }
  const reminders: DateReminder[] = []
  for (const draft of settings.dates.drafts) {
    const daysLeft = draft.date ? due(draft.date) : null
    if (daysLeft !== null) reminders.push({ kind: 'draft', draft, daysLeft })
  }
  const seasons = activeSeasonRanges(settings)
  for (const season of seasons) {
    const daysLeft = season.startDate <= today ? due(season.endDate) : null
    if (daysLeft !== null) reminders.push({ kind: 'season', season, lastSeason: season.index === seasons.length - 1, daysLeft })
  }
  return reminders
}
