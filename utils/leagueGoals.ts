// The goals tracker on a player's page: what the league rules still ask of them, and the
// shortest way there.
// - Games: a season that ends with fewer than SEASON_MINIMUM_GAMES games scores 0.
// - Tributes: the rating averages the best commanders with enough games; an open place among
//   them counts with the fallback MMR.
// - Colours: the commanders with enough games must cover all five by the league's end
//   (utils/commanderColors).

import { MAGIC_COLOR_NAMES, type MagicColor, type PlayerColorCoverage } from '~/utils/commanderColors'
import { SEASON_MINIMUM_GAMES, type LeagueSeasonRange } from '~/utils/leagueSettings'

export interface LeagueGoal {
  key: 'games' | 'tributes' | 'colors'
  label: string
  /** Null while it is not known yet (the commanders' colours are still loading). */
  current: number | null
  target: number
  done: boolean
  /** The rule behind it, as a tooltip. */
  rule: string
}

export interface LeagueGoals {
  goals: LeagueGoal[]
  /** What to do next, most urgent first; empty when everything is reached. */
  steps: string[]
  /** Everything is reached, as far as it is known. */
  complete: boolean
}

export interface LeagueGoalsInput {
  now: number
  seasons: LeagueSeasonRange[]
  /** When the player's games started. */
  gameTimes: number[]
  /** Seasons (1 = Season 1) an admin lets count whatever the number of games. */
  exceptedSeasons: readonly number[]
  commanders: Array<{ name: string, games: number, counts: boolean, retired: boolean }>
  /** How many commanders the rating averages for this player. */
  tributes: number
  minimumGames: number
  coverage: PlayerColorCoverage | null
}

const DAY_MS = 86_400_000

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

function joinNames(names: string[]) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

function formatDay(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

export function buildLeagueGoals(input: LeagueGoalsInput): LeagueGoals {
  const { now, seasons, coverage } = input
  const goals: LeagueGoal[] = []
  const steps: string[] = []
  const over = seasons.length > 0 && seasons.every((season) => season.endMs < now)

  // ── Games in the running season, or the next one before it starts ──
  const running = seasons.find((season) => season.startMs <= now && now <= season.endMs)
  const season = running ?? seasons.find((entry) => entry.startMs > now)
  if (season) {
    const games = input.gameTimes.filter((time) => time >= season.startMs && time <= season.endMs).length
    const excepted = input.exceptedSeasons.includes(season.index + 1)
    const missing = Math.max(0, SEASON_MINIMUM_GAMES - games)
    goals.push({
      key: 'games',
      label: `${season.label} games`,
      current: games,
      target: SEASON_MINIMUM_GAMES,
      done: excepted || missing === 0,
      rule: excepted
        ? `${season.label} counts whatever the number of games: exception by an admin`
        : `A season that ends with fewer than ${SEASON_MINIMUM_GAMES} games scores 0`,
    })
    if (!running) {
      steps.push(`${season.label} starts on ${formatDay(season.startDate)}`)
    } else if (!excepted && missing > 0) {
      const days = Math.ceil((season.endMs - now) / DAY_MS)
      const left = days <= 1 ? 'today is the last day' : `${days} days left`
      steps.push(`${plural(missing, 'more game')} by ${formatDay(season.endDate)} (${left}), or ${season.label} scores 0`)
    }
  }

  // ── Commanders with enough games ──
  const counting = Math.min(input.tributes, input.commanders.filter((commander) => commander.counts).length)
  const open = input.tributes - counting
  goals.push({
    key: 'tributes',
    label: 'Tributes',
    current: counting,
    target: input.tributes,
    done: open === 0,
    rule: `The rating averages the best ${plural(input.tributes, 'commander')} with at least ${plural(input.minimumGames, 'game')}`,
  })

  // ── Colours ──
  // Until every commander's colours are known, a missing colour may only be still loading.
  const colorsKnown = Boolean(coverage) && coverage!.unresolved.length === 0
  const missingColors = colorsKnown ? coverage!.missing : []
  goals.push({
    key: 'colors',
    label: 'Colours',
    current: colorsKnown ? coverage!.countedCount : null,
    target: 5,
    done: colorsKnown && missingColors.length === 0,
    rule: `Commanders with at least ${plural(input.minimumGames, 'game')} must cover all five colours by the end of the league; each missing one costs MMR`,
  })

  if (!over) {
    // Commanders still short of games, nearest to the minimum first. Retired ones are not played any more.
    const candidates = input.commanders
      .filter((commander) => !commander.counts && !commander.retired && commander.games > 0)
      .sort((left, right) => right.games - left.games || left.name.localeCompare(right.name))
    const gamesWith = (commander: { name: string, games: number }) => {
      const missing = Math.max(1, input.minimumGames - commander.games)
      return { text: `${plural(missing, 'more game')} with ${commander.name}`, one: missing === 1 }
    }
    const colorsOf = (name: string) => missingColors.filter((color) =>
      coverage!.colors.find((entry) => entry.color === color)?.commanders.some((commander) => commander.name === name))

    // The commanders that bring the missing colours: each time the one with the most of those
    // still missing; of equals, the one that needs fewest games.
    const picks: Array<{ name: string, games: number, colors: MagicColor[] }> = []
    let rest = missingColors
    while (rest.length) {
      const best = candidates
        .map((commander) => ({ ...commander, colors: colorsOf(commander.name).filter((color) => rest.includes(color)) }))
        .sort((left, right) => right.colors.length - left.colors.length)[0]
      if (!best?.colors.length) break
      picks.push(best)
      rest = rest.filter((color) => !best.colors.includes(color))
    }
    picks.sort((left, right) => right.games - left.games)
    picks.forEach((pick, index) => {
      const { text, one } = gamesWith(pick)
      const s = one ? 's' : ''
      const gain = picks.length === 1 && rest.length === 0
        ? `complete${s} all five colours`
        : `add${s} ${joinNames(pick.colors.map((color) => MAGIC_COLOR_NAMES[color]))}`
      steps.push(`${text} ${gain}${index < open ? ` and make${s} it a tribute` : ''}`)
    })
    if (rest.length === 5) steps.push('All five colours still need a commander')
    else if (rest.length) steps.push(`${joinNames(rest.map((color) => MAGIC_COLOR_NAMES[color]))} still need${rest.length === 1 ? 's' : ''} a commander`)

    // Tributes still open after those: the nearest other commander.
    if (open > picks.length) {
      const next = candidates.find((commander) => !picks.some((pick) => pick.name === commander.name))
      if (next) {
        const { text, one } = gamesWith(next)
        steps.push(`${text} make${one ? 's' : ''} it a tribute`)
      } else {
        const left = open - picks.length
        steps.push(`${plural(left, picks.length ? 'more tribute' : 'tribute')} still open: play any commander ${plural(input.minimumGames, 'time')}`)
      }
    }
  }

  return { goals, steps, complete: goals.every((goal) => goal.done) }
}
