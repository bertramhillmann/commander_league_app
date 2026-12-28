// "Looster Points" — the in-app currency/scoring system

export const MISSED_GAME_LPOINTS_3_PLAYER = 50
export const MISSED_GAME_LPOINTS_4_PLAYER = 60
export const MISSED_GAME_LPOINTS_5_PLAYER = 55

export const MISSED_GAME_LPOINTS_BY_PLAYER_COUNT: Record<number, number> = {
  3: MISSED_GAME_LPOINTS_3_PLAYER,
  4: MISSED_GAME_LPOINTS_4_PLAYER,
  5: MISSED_GAME_LPOINTS_5_PLAYER,
}

export interface LoosterPointTransaction {
  amount: number
  reason: string
  timestamp: Date
}

export function roundLoosterPoints(value: number): number {
  // Tied placements can create fractional L-Points (for example 13.75).
  return Math.round(value * 100) / 100
}

export function formatLoosterPoints(value: number | null | undefined): string {
  if (typeof value !== 'number' || Number.isNaN(value)) return '0'
  if (value === 0) return '0'
  return roundLoosterPoints(value).toFixed(2).replace(/\.?0+$/, '')
}

export function calcGameLoosterPoints(params: {
  placement: number
  eliminations: number
  commanderCasts: number
}): number {
  const placementBonus: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 }
  const base = placementBonus[params.placement] ?? 0
  const eliminationBonus = params.eliminations * 15
  const castBonus = params.commanderCasts * 5
  return base + eliminationBonus + castBonus
}

export function totalLoosterPoints(transactions: LoosterPointTransaction[]): number {
  return roundLoosterPoints(transactions.reduce((sum, t) => sum + t.amount, 0))
}

export function getMissedGameLoosterPoints(playerCount: number): number {
  return roundLoosterPoints(MISSED_GAME_LPOINTS_BY_PLAYER_COUNT[playerCount] ?? 0)
}

// ── Automatic Looster price ──────────────────────────────────────────────────
// Every league game pays every player about the same L-Points, played or missed:
// the placements of a pod average what missing it pays (50 / 60 / 55). So the
// L-Points of a player grow with the games of the whole league, and those with
// the number of players. The price keeps the Loosters per player of the 2026
// league, which ran at 240 L-Points.

/** The 2026 league: 7 players, 276 games, 14,720 L-Points per player (missed games and placements), Loosters at 240. */
export const AUTO_LOOSTER_REFERENCE = { year: 2026, players: 7, games: 276, lPointsPerPlayer: 14720, cost: 240 }
/** League games per player of the roster (2026: 276 games / 7 players). */
export const AUTO_LOOSTER_GAMES_PER_PLAYER = AUTO_LOOSTER_REFERENCE.games / AUTO_LOOSTER_REFERENCE.players
/** L-Points a player gets per league game, played or missed (2026: 3-, 4- and 5-player pods mixed). */
export const AUTO_LOOSTER_LPOINTS_PER_GAME = AUTO_LOOSTER_REFERENCE.lPointsPerPlayer / AUTO_LOOSTER_REFERENCE.games
/** Loosters a player could afford over the league (2026: 14,720 / 240). */
export const AUTO_LOOSTER_LOOSTERS_PER_PLAYER = AUTO_LOOSTER_REFERENCE.lPointsPerPlayer / AUTO_LOOSTER_REFERENCE.cost

export interface AutoLoosterCost {
  playerCount: number
  /** Games of the whole league. */
  leagueGames: number
  /** L-Points an average player gets over the league. */
  lPointsPerPlayer: number
  /** Whole L-Points; null without players. */
  cost: number | null
}

/** The Looster price for a league of `playerCount` players (see AUTO_LOOSTER_*). */
export function calcAutoLoosterCost(playerCount: number): AutoLoosterCost {
  const players = Math.max(0, Math.floor(Number.isFinite(playerCount) ? playerCount : 0))
  const leagueGames = players * AUTO_LOOSTER_GAMES_PER_PLAYER
  const lPointsPerPlayer = leagueGames * AUTO_LOOSTER_LPOINTS_PER_GAME
  const cost = Math.round(lPointsPerPlayer / AUTO_LOOSTER_LOOSTERS_PER_PLAYER)
  return { playerCount: players, leagueGames, lPointsPerPlayer, cost: cost > 0 ? cost : null }
}
