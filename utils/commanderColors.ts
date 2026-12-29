/**
 * The colour rule: across the commanders a player plays over the league, all five
 * colours of Magic must appear. Only commanders with the minimum number of games
 * count (the "minimum games per commander" of the player rating), and every such
 * commander counts, not just four. Whoever has not covered all five colours when
 * the league ends is not disqualified, but penalized: for every missing colour one
 * of their lowest counted commanders contributes 0 to the average commander MMR of
 * their rating (two colours missing: the two lowest).
 *
 * An admin can make exceptions for a player (utils/leagueSettings: PlayerRatingExceptions):
 * commanders that count with fewer games, and colours that count as covered.
 */
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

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

/** What an admin lets count for a player (a part of PlayerRatingExceptions). */
export interface ColorCoverageExceptions {
  commanders: readonly string[]
  colors: readonly string[]
}

export interface CoverageCommander {
  name: string
  games: number
  /** Colour identity; null while it is unknown (card not resolved yet). */
  colors: MagicColor[] | null
  counts: boolean
  /** Counts only because an admin made an exception for it. */
  excepted?: boolean
}

export interface ColorCoverageEntry {
  color: MagicColor
  state: ColorCoverageState
  /** Commanders with this colour, those that count first. */
  commanders: CoverageCommander[]
  /** Counted because an admin made an exception for the colour. */
  excepted?: boolean
}

/** penalized: the league is over and colours are missing (see colorPenaltyPlayers). */
export type ColorRuleStatus = 'complete' | 'open' | 'penalized'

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
 * @param leagueEnded once the league is over an incomplete player is penalized
 * @param exceptions what an admin lets count for this player
 */
export function buildPlayerColorCoverage(
  commanderGames: ReadonlyMap<string, number>,
  identities: Readonly<Record<string, readonly string[] | undefined>>,
  minimumGames: number,
  leagueEnded: boolean,
  exceptions: ColorCoverageExceptions = { commanders: [], colors: [] },
): PlayerColorCoverage {
  const minimum = Math.max(1, Math.round(minimumGames))
  const exceptedCommanders = new Set(exceptions.commanders.map((name) => normalizeDeckIdentityKey(name)))
  const commanders: CoverageCommander[] = [...commanderGames.entries()]
    .map(([name, games]) => {
      const identity = identities[commanderColorKey(name)]
      const excepted = games < minimum && exceptedCommanders.has(normalizeDeckIdentityKey(name))
      return { name, games, colors: identity ? toMagicColors(identity) : null, counts: games >= minimum || excepted, ...(excepted ? { excepted } : {}) }
    })
    .sort((left, right) => Number(right.counts) - Number(left.counts) || right.games - left.games || left.name.localeCompare(right.name))

  const colors = MAGIC_COLORS.map((color): ColorCoverageEntry => {
    const withColor = commanders.filter((commander) => commander.colors?.includes(color))
    const played = withColor.some((commander) => commander.counts)
    const excepted = !played && exceptions.colors.includes(color)
    const state: ColorCoverageState = played || excepted
      ? 'counted'
      : withColor.length ? 'pending' : 'missing'
    return { color, state, commanders: withColor, ...(excepted ? { excepted } : {}) }
  })

  const missing = colors.filter((entry) => entry.state !== 'counted').map((entry) => entry.color)
  return {
    colors,
    countedCount: MAGIC_COLORS.length - missing.length,
    missing,
    minimumGames: minimum,
    status: missing.length === 0 ? 'complete' : leagueEnded ? 'penalized' : 'open',
    unresolved: commanders.filter((commander) => commander.colors === null).map((commander) => commander.name),
  }
}

/**
 * The colour rule's penalty: players whose counted commanders miss colours, with how
 * many they miss (that many counted commanders count 0). A player whose commanders
 * are not all known yet is left out until they are, so a slow card lookup never
 * costs anyone.
 */
export function colorPenaltyPlayers(coverage: ReadonlyMap<string, PlayerColorCoverage>) {
  return new Map([...coverage]
    .filter(([, entry]) => entry.missing.length > 0 && entry.unresolved.length === 0)
    .map(([playerName, entry]) => [playerName, entry.missing.length] as const))
}
