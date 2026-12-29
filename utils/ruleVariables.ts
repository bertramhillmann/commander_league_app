import {
  buildLeagueSeasonRanges,
  PLAYER_RATING_WEIGHT_KEYS,
  type PlayerRatingWeights,
  type ResolvedLeagueSettings,
  type ShopRelease,
} from '~/utils/leagueSettings'

/**
 * Admin settings that rule texts can link to. A linked value is stored in the rule
 * HTML as `<span data-setting="key">value</span>`; the value inside is a snapshot,
 * replaced with the current setting whenever the rules are shown.
 */
export interface RuleVariable {
  key: string
  group: string
  label: string
  value: string
}

const LOCALE = 'de-DE'

const WEIGHT_LABELS: Record<keyof PlayerRatingWeights, string> = {
  recentPerformance: 'Season Rating',
  allTimePerformance: 'All-time Performance',
  seasonPoints: 'Season Points',
  winRate: 'Winrate',
  commanderMMRContext: 'Performance vs. stronger Commanders',
  averageCommanderMMR: 'Average Commander MMR',
  commanderPoints: 'Activity',
  clutch: 'Clutch',
  commanderDiversity: 'Commander Diversity',
}

export function listRuleVariables(settings: ResolvedLeagueSettings): RuleVariable[] {
  const { shop, seasons, playerRating } = settings
  const variables: RuleVariable[] = [
    { key: 'shop.loosterCost', group: 'Shop', label: 'Looster cost', value: `${fmtNumber(shop.loosterCost)} L-Punkte` },
    { key: 'shop.loosterCostNumber', group: 'Shop', label: 'Looster cost (number only)', value: fmtNumber(shop.loosterCost) },
    { key: 'shop.loosterPrizePoolShare', group: 'Shop', label: 'Prize pool share', value: `${fmtNumber(shop.loosterPrizePoolShare)} %` },
    { key: 'shop.commanderSlot2Cost', group: 'Shop', label: 'Commander slot 2 cost', value: `${fmtNumber(shop.commanderSlot2Cost)} L-Punkte` },
    { key: 'shop.commanderSlot2Release', group: 'Shop', label: 'Commander slot 2 on sale from', value: fmtRelease(shop.commanderSlot2Release) },
    { key: 'shop.commanderSlot3Cost', group: 'Shop', label: 'Commander slot 3 cost', value: `${fmtNumber(shop.commanderSlot3Cost)} L-Punkte` },
    { key: 'shop.commanderSlot3Release', group: 'Shop', label: 'Commander slot 3 on sale from', value: fmtRelease(shop.commanderSlot3Release) },

    { key: 'dates.leagueStart', group: 'Dates', label: 'League start', value: fmtDate(seasons.leagueStartDate) },
    { key: 'dates.leagueEnd', group: 'Dates', label: 'League end', value: fmtDate(seasons.leagueEndDate) },
    { key: 'dates.leagueEnd.long', group: 'Dates', label: 'League end, written out', value: fmtLongDate(seasons.leagueEndDate) },
    { key: 'dates.leagueEnd.dayMonth', group: 'Dates', label: 'League end, day and month', value: fmtLongDate(seasons.leagueEndDate, false) },
    { key: 'dates.seasonCount', group: 'Dates', label: 'Number of seasons', value: fmtNumber(seasons.seasonCount) },
    // "First Game Until" (admin settings): the last day for a new player's first counting game.
    { key: 'dates.firstGameUntil', group: 'Dates', label: 'First game until (joining deadline)', value: fmtDate(settings.joining.firstGameUntil) },
    { key: 'dates.firstGameUntil.long', group: 'Dates', label: 'First game until, written out', value: fmtLongDate(settings.joining.firstGameUntil) },
    { key: 'dates.firstGameUntil.dayMonth', group: 'Dates', label: 'First game until, day and month', value: fmtLongDate(settings.joining.firstGameUntil, false) },
    ...buildLeagueSeasonRanges(seasons).flatMap((season) => [
      { key: `dates.season${season.index + 1}.start`, group: 'Dates', label: `${season.label} start`, value: fmtDate(season.startDate) },
      { key: `dates.season${season.index + 1}.end`, group: 'Dates', label: `${season.label} end`, value: fmtDate(season.endDate) },
    ]),
    // Free dates by id, so renaming or moving one keeps the rules linked: "5. Dezember 2027".
    ...settings.dates.freeDates.filter((entry) => entry.date).flatMap((entry) => [
      { key: `dates.free.${entry.id}`, group: 'Dates', label: entry.title, value: fmtDate(entry.date) },
      { key: `dates.free.${entry.id}.long`, group: 'Dates', label: `${entry.title}, written out`, value: fmtLongDate(entry.date) },
      { key: `dates.free.${entry.id}.dayMonth`, group: 'Dates', label: `${entry.title}, day and month`, value: fmtLongDate(entry.date, false) },
    ]),

    ...[3, 4, 5].flatMap((playerCount) => (settings.points[playerCount] ?? []).flatMap((rating, index) => [
      { key: `points.${playerCount}.${index + 1}.lPoints`, group: 'Placement points', label: `${playerCount} players, place ${index + 1}: L-Points`, value: fmtNumber(rating.lPoints) },
      { key: `points.${playerCount}.${index + 1}.points`, group: 'Placement points', label: `${playerCount} players, place ${index + 1}: points`, value: fmtNumber(rating.points) },
    ])),

    { key: 'rating.provisionalGames', group: 'Player Rating', label: 'Provisional games', value: fmtNumber(playerRating.provisionalGames) },
    { key: 'rating.activityGamesForMax', group: 'Player Rating', label: 'Games for maximum activity', value: fmtNumber(playerRating.activityGamesForMax) },
    { key: 'rating.topCommandersForAverageMmr', group: 'Player Rating', label: 'Top commanders counted for avg MMR', value: fmtNumber(playerRating.topCommandersForAverageMmr) },
    { key: 'rating.minimumGamesForAverageCommanderMmr', group: 'Player Rating', label: 'Min games for a commander to count', value: fmtNumber(playerRating.minimumGamesForAverageCommanderMmr) },
    { key: 'rating.mmrPointModifierCap', group: 'Player Rating', label: 'MMR point modifier cap', value: `${fmtNumber(playerRating.commanderMMRPointModifier.maxModifierPercent)} %` },
    ...PLAYER_RATING_WEIGHT_KEYS.map((key) => ({
      key: `rating.weights.${key}`,
      group: 'Player Rating weights',
      label: WEIGHT_LABELS[key],
      value: `${fmtNumber(Math.round(playerRating.weights[key] * 1000) / 10)} %`,
    })),
  ]
  return variables
}

const VARIABLE_SPAN = /<span\b[^>]*\bdata-setting\s*=\s*"([\w.-]+)"[^>]*>([\s\S]*?)<\/span>/gi

/**
 * Puts the current values into the linked spans of rule HTML. `editable` marks
 * them as single, non-editable chips for the rich text editor. A key the settings
 * no longer know keeps its stored value.
 */
export function renderRuleVariables(html: string, variables: RuleVariable[], { editable = false } = {}) {
  if (!html.includes('data-setting')) return html
  const byKey = new Map(variables.map((variable) => [variable.key, variable]))
  return html.replace(VARIABLE_SPAN, (_match, key: string, stored: string) => {
    const variable = byKey.get(key)
    return ruleVariableHtml(key, variable ? escapeHtml(variable.value) : stored, {
      editable,
      title: variable ? `${variable.group}: ${variable.label}` : 'Unknown setting',
    })
  })
}

export function ruleVariableHtml(key: string, valueHtml: string, { editable = false, title = '' } = {}) {
  const attrs = [
    'class="rule-var"',
    `data-setting="${escapeHtml(key)}"`,
    editable ? 'contenteditable="false"' : '',
    title ? `title="${escapeHtml(title)}"` : '',
  ].filter(Boolean).join(' ')
  return `<span ${attrs}>${valueHtml}</span>`
}

function fmtNumber(value: number) {
  return Number.isFinite(value) ? value.toLocaleString(LOCALE, { maximumFractionDigits: 3 }) : '–'
}

function fmtDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? `${match[3]}.${match[2]}.${match[1]}` : '–'
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

/** "5. Dezember 2027", or "5. Dezember" without the year. */
function fmtLongDate(value: string, withYear = true) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return '–'
  const dayMonth = `${Number(match[3])}. ${MONTHS[Number(match[2]) - 1]}`
  return withYear ? `${dayMonth} ${match[1]}` : dayMonth
}

function fmtRelease(release: ShopRelease) {
  return release.date ? fmtDate(release.date) : `Season ${release.season}`
}

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char] ?? char)
}
