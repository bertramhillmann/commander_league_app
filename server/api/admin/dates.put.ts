import { randomUUID } from 'node:crypto'
import { EventArtwork } from '../../models/EventArtwork'
import { Settings } from '../../models/Settings'
import { sendDateReminders } from '../../utils/dateReminders'
import { toPublicSettings } from '../../utils/leagueSettingsDocument'
import { withPlayerLoosterCost } from '../../utils/loosterCost'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requireAdminSession } from '../../utils/playerAuth'
import { cardCatalogDatabase } from '../../utils/cardCatalog'
import { MAX_DRAFT_EVENTS, MAX_EVENT_SET_BOOSTERS, MAX_FREE_DATES, normalizeDay, normalizeEventBoosters, normalizeLeagueEvents, type LeagueEvents } from '~/utils/leagueEvents'
import { buildLeagueSeasonRanges, type SeasonConfig } from '~/utils/leagueSettings'

const MAX_SEASONS = 12

const fail = (statusMessage: string) => createError({ statusCode: 400, statusMessage })

/** Saves the admin page "Dates": the league window, its seasons, draft events and free dates. */
export default defineEventHandler(async (event) => {
  noStore(event)
  requireAdminSession(event)
  const body = await readBody<{ seasons?: Partial<SeasonConfig>, events?: Partial<LeagueEvents> }>(event).catch(() => null)
  if (!body?.seasons || !body.events) throw fail('The dates are missing.')

  const seasons = parseSeasons(body.seasons)
  await connectToDatabase()
  const dates = await parseEvents(body.events)

  const updated = await Settings.findOneAndUpdate(
    { key: 'league' },
    { $set: { key: 'league', standings: { seasonalRanking: seasons }, dates } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean()

  // Pictures no event shows any more. Recent ones may belong to another admin's unsaved form.
  await EventArtwork.deleteMany({
    _id: { $nin: dates.drafts.map((draft) => draft.artwork).filter(Boolean) },
    createdAt: { $lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
  }).catch((error) => console.warn('[Dates] Could not clean up artwork', error?.message))
  // A date moved into (or out of) the coming week: players hear about it right away.
  await sendDateReminders().catch((error) => console.warn('[Dates] Could not send reminders', error?.message))

  return { settings: await withPlayerLoosterCost(toPublicSettings(updated!)) }
})

const SET_CODE = /^[a-z0-9]{2,6}$/

/** The name Scryfall gives a set code; empty for a set it does not list (yet). */
async function catalogSetName(code: string) {
  try {
    const db = await cardCatalogDatabase()
    const set = await db.collection('scryfallsets').findOne({ code }, { projection: { _id: 0, name: 1 } })
    return typeof set?.name === 'string' ? set.name : ''
  } catch {
    return ''
  }
}

function parseDay(value: unknown, what: string) {
  const day = normalizeDay(value)
  if (value && !day) throw fail(`${what} is not a date.`)
  return day
}

function parseSeasons(value: Partial<SeasonConfig>): SeasonConfig {
  const leagueStartDate = parseDay(value.leagueStartDate, 'The league start')
  const leagueEndDate = parseDay(value.leagueEndDate, 'The league end')
  if (leagueStartDate && leagueEndDate && leagueEndDate < leagueStartDate) throw fail('The league ends before it starts.')

  const enabled = value.enabled === true
  const seasonCount = Number(value.seasonCount)
  if (!Number.isInteger(seasonCount) || seasonCount < 1 || seasonCount > MAX_SEASONS) {
    throw fail(`The league can have 1 to ${MAX_SEASONS} seasons.`)
  }
  const seasonStartDates = Array.from({ length: seasonCount }, (_unused, index) =>
    parseDay(value.seasonStartDates?.[index], `The start of Season ${index + 1}`))
  const seasons: SeasonConfig = { enabled, leagueStartDate, leagueEndDate, seasonCount, seasonStartDates }
  if (!enabled) return seasons

  if (!leagueStartDate || !leagueEndDate) throw fail('Seasons need a league start and a league end.')
  const outside = seasonStartDates.findIndex((day) => day && (day < leagueStartDate || day > leagueEndDate))
  if (outside !== -1) throw fail(`Season ${outside + 1} has to start between the league start and the league end.`)
  const ranges = buildLeagueSeasonRanges(seasons)
  const unordered = ranges.findIndex((season, index) => index > 0 && season.startDate <= ranges[index - 1]!.startDate)
  if (unordered !== -1) {
    throw fail(`Season ${unordered + 1} (${ranges[unordered]!.startDate}) has to start after Season ${unordered} (${ranges[unordered - 1]!.startDate}).`)
  }
  return seasons
}

async function parseEvents(value: Partial<LeagueEvents>): Promise<LeagueEvents> {
  const drafts = Array.isArray(value.drafts) ? value.drafts : []
  const freeDates = Array.isArray(value.freeDates) ? value.freeDates : []
  if (drafts.length > MAX_DRAFT_EVENTS) throw fail(`A league year has ${MAX_DRAFT_EVENTS} draft events at most.`)
  if (freeDates.length > MAX_FREE_DATES) throw fail(`There can be ${MAX_FREE_DATES} free dates at most.`)

  // The set is taken as typed: a draft can be announced before Scryfall lists its set.
  const resolvedDrafts = []
  for (const draft of drafts) {
    parseDay(draft?.date, 'The day of a draft event')
    const set = typeof draft?.set === 'string' ? draft.set.trim().toLowerCase() : ''
    if (set && !SET_CODE.test(set)) throw fail(`“${draft.set}” is no set code: use 2 to 6 letters or digits.`)
    const setName = typeof draft?.setName === 'string' ? draft.setName.trim() : ''
    const boosters = (draft as { boosters?: unknown })?.boosters
    if (boosters !== undefined && normalizeEventBoosters(boosters) !== Number(boosters)) {
      throw fail(`An Event-Set has 1 to ${MAX_EVENT_SET_BOOSTERS} boosters.`)
    }
    resolvedDrafts.push({ ...draft, id: draft?.id || randomUUID(), set, setName: setName || (set ? await catalogSetName(set) : '') })
  }
  for (const entry of freeDates) {
    const title = typeof entry?.title === 'string' ? entry.title.trim() : ''
    if (!title) throw fail('Every free date needs a name.')
    const date = parseDay(entry.date, `The day of “${title}”`)
    if (!date) throw fail(`Choose the day of “${title}”.`)
    const endDate = parseDay(entry.endDate, `The last day of “${title}”`)
    if (endDate && endDate < date) throw fail(`“${title}” ends before it starts.`)
  }

  const events = normalizeLeagueEvents({
    drafts: resolvedDrafts,
    freeDates: freeDates.map((entry) => ({ ...entry, id: entry.id || randomUUID() })),
  })
  const artworks = [...new Set(events.drafts.map((draft) => draft.artwork).filter(Boolean))]
  if (await EventArtwork.countDocuments({ _id: { $in: artworks } }) !== artworks.length) {
    throw fail('The artwork of a draft event is no longer there. Please upload it again.')
  }
  return events
}
