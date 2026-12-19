/**
 * The dates admins set beside the seasons (admin page "Dates"): the league's
 * draft and sealed events, and free dates such as big play sessions. Stored in
 * the league settings under `dates`. All days are YYYY-MM-DD and begin at
 * midnight UTC, like the seasons.
 */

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
