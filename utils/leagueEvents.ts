/**
 * The dates admins set beside the seasons (admin page "Dates"): the league's
 * draft and sealed events, and free dates such as big play sessions. Stored in
 * the league settings under `dates`. All days are YYYY-MM-DD and begin at
 * midnight German time, like the seasons (utils/timeZone).
 */
import { leagueDayStart } from '~/utils/timeZone'

/** Draft / sealed events per league year. */
export const MAX_DRAFT_EVENTS = 4
export const MAX_FREE_DATES = 60
export const MAX_EVENT_TITLE_LENGTH = 80
export const MAX_EVENT_NOTE_LENGTH = 300

export type DraftEventKind = 'draft' | 'sealed'

export interface DraftEvent {
  id: string
  kind: DraftEventKind
  /** Empty while the day is not decided. */
  date: string
  /** Set code, lower case; empty while the set is not decided. Scryfall may not list it yet (unreleased sets). */
  set: string
  setName: string
  /** Id of the uploaded picture (server/models/EventArtwork); empty without one. */
  artwork: string
  /** Boosters each player opens at the event: their Event-Set holds this many (default EVENT_SET_BOOSTERS). */
  boosters: number
}

export interface FreeDate {
  id: string
  title: string
  date: string
  /** Last day, for dates longer than one day; else empty. */
  endDate: string
  note: string
}

export interface LeagueEvents {
  drafts: DraftEvent[]
  freeDates: FreeDate[]
}

/** The day as YYYY-MM-DD; '' for anything that is not a real day. */
export function normalizeDay(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return ''
  const day = value.trim()
  const time = Date.parse(`${day}T00:00:00Z`)
  // 2027-02-30 is read as 2 March by some engines and refused by others.
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day ? day : ''
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const eventId = (value: unknown) => (typeof value === 'string' && /^[a-z0-9-]{1,40}$/i.test(value) ? value : '')

/** Events as stored: in date order, undecided days last; entries that say nothing are dropped. */
export function normalizeLeagueEvents(raw: unknown): LeagueEvents {
  const source = (raw && typeof raw === 'object' ? raw : {}) as { drafts?: unknown, freeDates?: unknown }
  const entries = (value: unknown) => (Array.isArray(value) ? value : [])
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')

  const drafts = entries(source.drafts).map((entry): DraftEvent => {
    const set = text(entry.set, 6).toLowerCase()
    return {
      id: eventId(entry.id),
      kind: entry.kind === 'sealed' ? 'sealed' : 'draft',
      date: normalizeDay(entry.date),
      set: /^[a-z0-9]{2,6}$/.test(set) ? set : '',
      setName: text(entry.setName, 100),
      artwork: typeof entry.artwork === 'string' && /^[a-f0-9]{24}$/i.test(entry.artwork) ? entry.artwork : '',
      boosters: normalizeEventBoosters(entry.boosters),
    }
  }).filter((event) => event.date || event.set || event.setName || event.artwork)

  const freeDates = entries(source.freeDates).map((entry): FreeDate => {
    const date = normalizeDay(entry.date)
    const endDate = normalizeDay(entry.endDate)
    return {
      id: eventId(entry.id),
      title: text(entry.title, MAX_EVENT_TITLE_LENGTH),
      date,
      endDate: endDate > date ? endDate : '',
      note: text(entry.note, MAX_EVENT_NOTE_LENGTH),
    }
  }).filter((event) => event.date && event.title)

  const byDate = (left: { date: string }, right: { date: string }) => (left.date || '9').localeCompare(right.date || '9')
  return {
    drafts: drafts.sort(byDate).slice(0, MAX_DRAFT_EVENTS),
    freeDates: freeDates.sort(byDate).slice(0, MAX_FREE_DATES),
  }
}

export function eventArtworkUrl(artwork: string) {
  return artwork ? `/api/dates/artwork/${artwork}` : ''
}

export function draftKindLabel(kind: DraftEventKind) {
  return kind === 'sealed' ? 'Sealed event' : 'Draft'
}

/** Boosters a player may add as the Event-Set of a draft or sealed event, unless the admins set another number for it. */
export const EVENT_SET_BOOSTERS = 6
export const MAX_EVENT_SET_BOOSTERS = 12

/** An event's booster count as stored: a whole number from 1 to MAX_EVENT_SET_BOOSTERS, else the default. */
export function normalizeEventBoosters(value: unknown) {
  const boosters = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof boosters === 'number' && Number.isInteger(boosters) && boosters >= 1 && boosters <= MAX_EVENT_SET_BOOSTERS
    ? boosters
    : EVENT_SET_BOOSTERS
}

/**
 * The events a player can add an Event-Set for: those whose day has begun (German
 * time), latest first. Events without a day or an id are left out.
 */
export function openEventSetEvents(events: Partial<LeagueEvents> | null | undefined, now = Date.now()): DraftEvent[] {
  return (events?.drafts ?? [])
    .filter((event) => event.id && event.date && leagueDayStart(event.date) <= now)
    .sort((left, right) => right.date.localeCompare(left.date))
}

/** "Sealed event · Foundations (FDN) · 13 Mar 2027": an event as the Event-Set source names it. */
export function eventSetEventLabel(event: Pick<DraftEvent, 'kind' | 'date' | 'set' | 'setName'>) {
  const set = event.set ? (event.setName ? `${event.setName} (${event.set.toUpperCase()})` : event.set.toUpperCase()) : event.setName
  const day = event.date
    ? new Date(`${event.date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : ''
  return [draftKindLabel(event.kind), set, day].filter(Boolean).join(' · ')
}

/** A set a draft or sealed event of the league is about, while that event is still to come. */
export interface DraftLockedSet {
  set: string
  setName: string
  kind: DraftEventKind
  /** The day of the event the set opens with; empty while it is not decided. */
  date: string
}

/**
 * Sets whose cards are not legal in the league yet. A new set opens with the
 * league's draft (or sealed event) of it, not with its release: Nauctis may be
 * in the shops in February, but if the league drafts it in March, no Looster,
 * draft or starting set of it counts before that day. A set is locked while an
 * event names it and none of the events naming it has begun (days begin at
 * midnight UTC). Sets no event names are not affected.
 */
export function draftLockedSets(events: Partial<LeagueEvents> | null | undefined, now = Date.now()): DraftLockedSet[] {
  const bySet = new Map<string, DraftEvent[]>()
  for (const event of events?.drafts ?? []) {
    if (event.set) bySet.set(event.set, [...(bySet.get(event.set) ?? []), event])
  }
  return [...bySet.entries()].flatMap(([set, list]) => {
    if (list.some((event) => event.date && leagueDayStart(event.date) <= now)) return []
    // The earliest decided day; undecided days come last.
    const next = [...list].sort((left, right) => (left.date || '9').localeCompare(right.date || '9'))[0]!
    return [{ set, setName: list.find((event) => event.setName)?.setName ?? '', kind: next.kind, date: next.date }]
  })
}

/** The locked set with this code, if it is one. */
export function findDraftLockedSet(locked: DraftLockedSet[], code: string | null | undefined) {
  const key = (code ?? '').trim().toLowerCase()
  return key ? locked.find((entry) => entry.set === key) ?? null : null
}

/** "Nauctis (NAU) is not open yet: its cards are legal from the league's draft on 13 Mar 2027." */
export function draftLockMessage(locked: DraftLockedSet) {
  const code = locked.set.toUpperCase()
  const name = locked.setName ? `${locked.setName} (${code})` : code
  const event = locked.kind === 'sealed' ? 'sealed event' : 'draft'
  const day = locked.date
    ? new Date(`${locked.date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : ''
  return day
    ? `${name} is not open yet: its cards are legal from the league's ${event} on ${day}.`
    : `${name} is not open yet: its cards are legal from the league's ${event} of it (its day is not set yet).`
}
