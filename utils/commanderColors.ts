/**
 * The colour rule: across the commanders a player plays over the league, all five
 * colours of Magic must appear. Only commanders with the minimum number of games
 * count (the "minimum games per commander" of the player rating), and every such
 * commander counts, not just four. Whoever has not covered all five colours when
 * the league ends is disqualified.
 */

export type MagicColor = 'W' | 'U' | 'B' | 'R' | 'G'

export const MAGIC_COLORS: MagicColor[] = ['W', 'U', 'B', 'R', 'G']

export const MAGIC_COLOR_NAMES: Record<MagicColor, string> = {
  W: 'White',
  U: 'Blue',
  B: 'Black',
  R: 'Red',
  G: 'Green',
}

/** How far a colour is covered: by a commander with enough games, only by one still short of them, or not at all. */
export type ColorCoverageState = 'counted' | 'pending' | 'missing'

export interface CoverageCommander {
  name: string
  games: number
  /** Colour identity; null while it is unknown (card not resolved yet). */
  colors: MagicColor[] | null
  counts: boolean
}

export interface ColorCoverageEntry {
  color: MagicColor
  state: ColorCoverageState
  /** Commanders with this colour, those that count first. */
  commanders: CoverageCommander[]
}

export type ColorRuleStatus = 'complete' | 'open' | 'disqualified'

export interface PlayerColorCoverage {
  colors: ColorCoverageEntry[]
  countedCount: number
  missing: MagicColor[]
  minimumGames: number
  status: ColorRuleStatus
  /** Commanders whose colour identity is not known yet. */
  unresolved: string[]
}

export function toMagicColors(values: readonly string[] | null | undefined): MagicColor[] {
  const set = new Set(values ?? [])
  return MAGIC_COLORS.filter((color) => set.has(color))
}

export function commanderColorKey(name: string) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * @param commanderGames games per commander of one player
 * @param identities colour identity by commanderColorKey(name); missing while unknown
 * @param leagueEnded once the league is over an incomplete player is disqualified
 */
export function buildPlayerColorCoverage(
  commanderGames: ReadonlyMap<string, number>,
  identities: Readonly<Record<string, readonly string[] | undefined>>,
  minimumGames: number,
  leagueEnded: boolean,
): PlayerColorCoverage {
  const minimum = Math.max(1, Math.round(minimumGames))
  const commanders: CoverageCommander[] = [...commanderGames.entries()]
    .map(([name, games]) => {
      const identity = identities[commanderColorKey(name)]
      return { name, games, colors: identity ? toMagicColors(identity) : null, counts: games >= minimum }
    })
    .sort((left, right) => Number(right.counts) - Number(left.counts) || right.games - left.games || left.name.localeCompare(right.name))

  const colors = MAGIC_COLORS.map((color): ColorCoverageEntry => {
    const withColor = commanders.filter((commander) => commander.colors?.includes(color))
    const state: ColorCoverageState = withColor.some((commander) => commander.counts)
      ? 'counted'
      : withColor.length ? 'pending' : 'missing'
    return { color, state, commanders: withColor }
  })

  const missing = colors.filter((entry) => entry.state !== 'counted').map((entry) => entry.color)
  return {
    colors,
    countedCount: MAGIC_COLORS.length - missing.length,
    missing,
    minimumGames: minimum,
    status: missing.length === 0 ? 'complete' : leagueEnded ? 'disqualified' : 'open',
    unresolved: commanders.filter((commander) => commander.colors === null).map((commander) => commander.name),
  }
}

/** One line per colour, for a tooltip. */
export function describeColorCoverage(coverage: PlayerColorCoverage) {
  const lines = coverage.colors.map((entry) => {
    const name = MAGIC_COLOR_NAMES[entry.color]
    if (entry.state === 'missing') return `${name}: not played yet`
    const list = entry.commanders
      .map((commander) => commander.counts ? commander.name : `${commander.name} (${commander.games}/${coverage.minimumGames} games)`)
      .join(' · ')
    return `${name}: ${list}`
  })
  const head = coverage.status === 'complete'
    ? 'All five colours covered'
    : coverage.status === 'disqualified'
      ? `Disqualified: ${coverage.missing.map((color) => MAGIC_COLOR_NAMES[color]).join(', ')} not covered`
      : `${coverage.countedCount}/5 colours covered (commanders with ${coverage.minimumGames}+ games count)`
  return [head, ...lines].join('\n')
}
