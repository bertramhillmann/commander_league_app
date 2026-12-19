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
// The price is chosen so that the L-Points a player gets for missed games over
// the league buy about one Looster per week.

/** Games an average player plays over the league. */
export const AUTO_LOOSTER_GAMES_PER_PLAYER = 40
/** Loosters an average player should afford from missed games alone: one a week. */
export const AUTO_LOOSTER_LOOSTERS_PER_PLAYER = 50
/** Pod size the estimate assumes. */
export const AUTO_LOOSTER_POD_SIZE = 4

export interface AutoLoosterCost {
  playerCount: number
  /** Games of the whole league: every player's games, divided among the pods. */
  leagueGames: number
  /** Games an average player is not part of. */
  missedGames: number
  /** L-Points an average player gets for those. */
  missedLoosterPoints: number
  /** Whole L-Points; null when nobody misses games (no more players than one pod). */
  cost: number | null
}

/** The Looster price for a league of `playerCount` players (see AUTO_LOOSTER_*). */
export function calcAutoLoosterCost(playerCount: number): AutoLoosterCost {
  const players = Math.max(0, Math.floor(Number.isFinite(playerCount) ? playerCount : 0))
  const leagueGames = (players * AUTO_LOOSTER_GAMES_PER_PLAYER) / AUTO_LOOSTER_POD_SIZE
  const missedGames = Math.max(0, leagueGames - AUTO_LOOSTER_GAMES_PER_PLAYER)
  const missedLoosterPoints = roundLoosterPoints(missedGames * getMissedGameLoosterPoints(AUTO_LOOSTER_POD_SIZE))
  const cost = Math.round(missedLoosterPoints / AUTO_LOOSTER_LOOSTERS_PER_PLAYER)
  return { playerCount: players, leagueGames, missedGames, missedLoosterPoints, cost: cost > 0 ? cost : null }
}
