import type {
  CommanderState,
  PlayerGameRecord,
  PlayerState,
  ProcessedGame,
} from '~/composables/useLeagueState'
import { formatAveragePoints } from '~/utils/averagePoints'
import { LEAGUE_TIME_ZONE } from '~/utils/timeZone'
import { PROJECTION_MODEL, type LeagueProjection } from '~/utils/league/projection'
import {
  buildLeagueSeasonRanges,
  hasActiveSeasons,
  type LeagueSeasonRange,
  type ResolvedLeagueSettings,
} from '~/utils/leagueSettings'
import {
  buildPlayerCommanderPickSuggestions,
  type PlayerCommanderPickSuggestion,
} from '~/utils/playerSuggestions'

export interface PlacementPrognosisExplanation {
  summary: string
  pace: string
  performance: string
  method: string
}

export interface PlacementPrognosisDetails {
  projectedRank: number
  totalPlayers: number
  /** e.g. "#2–#4": where the player ends up in 8 of 10 simulations. */
  likelyRange: string
  currentRating: number
  projectedRating: number
  /** Expected games of this player until the league ends. */
  remainingGames: number
  currentPoints: number
  /** Expected average points in those games (null when none are left). */
  expectedPoints: number | null
  /** The running season's end, when the league goes on after it. */
  season: { label: string; rank: number } | null
  /** No games are left to play: the projected rank is the final one. */
  finished: boolean
  explanation: PlacementPrognosisExplanation
}

export interface PlacementPrognosisResult {
  /** Null while the player has too few games (or the league was not projected yet). */
  prognosis: PlacementPrognosisDetails | null
  minimumGames: number
  commanderSuggestions: PlayerCommanderPickSuggestion[]
}

const WEEK_MS = 7 * 86_400_000

/** One player's view of the league projection (`utils/league/projection.ts`), ready to show. */
export function buildPlacementPrognosis(
  playerName: string,
  games: ProcessedGame[],
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
  players: Record<string, PlayerState>,
  commanders: Record<string, CommanderState>,
  projection: LeagueProjection | null,
  settings: ResolvedLeagueSettings,
): PlacementPrognosisResult {
  const minimumGames = settings.playerRating.provisionalGames
  const playedGames = games.filter((game) => gameRecords[playerName]?.[game.gameId])
  const player = projection?.players[playerName]
  if (!projection || !player || playedGames.length < minimumGames) {
    return { prognosis: null, minimumGames, commanderSuggestions: [] }
  }

  const { league, season } = player
  const finished = projection.remainingLeagueGames <= 0
  const currentPoints = averagePoints(playedGames.map((game) => gameRecords[playerName][game.gameId]))
  const likelyRange = league.rankLow === league.rankHigh
    ? `#${league.rankLow}`
    : `#${league.rankLow}–#${league.rankHigh}`
  const remainingGames = Math.round(league.remainingGames)
  const endLabel = projection.horizon.configured
    ? `the league end (${formatDay(projection.horizon.leagueEndMs)})`
    : `the end of the year (${formatDay(projection.horizon.leagueEndMs)})`

  return {
    prognosis: {
      projectedRank: league.rank,
      totalPlayers: projection.totalPlayers,
      likelyRange,
      currentRating: player.currentRating,
      projectedRating: league.rating,
      remainingGames,
      currentPoints,
      expectedPoints: player.expectedPoints,
      season: season && projection.horizon.season
        ? { label: projection.horizon.season.label, rank: season.rank }
        : null,
      finished,
      explanation: {
        summary: finished
          ? `The league is over: #${league.rank} of ${projection.totalPlayers} with a rating of ${Math.round(league.rating)}.`
          : `#${league.rank} of ${projection.totalPlayers} at ${endLabel}, with a rating of about ${Math.round(league.rating)} (now ${Math.round(player.currentRating)}). In 8 of 10 simulations the final rank is ${likelyRange}.`,
        pace: describePace(playedGames, remainingGames, finished),
        performance: describePerformance(
          playerName,
          playedGames,
          gameRecords,
          hasActiveSeasons(settings.seasons) ? buildLeagueSeasonRanges(settings.seasons) : [],
          currentPoints,
          player.expectedPoints,
        ),
        method: finished
          ? 'No games are left to simulate.'
          : `The games still to come are simulated ${PROJECTION_MODEL.simulations} times from all games played so far (recent ones count more), then scored with the real player rating, so a new season shifts the result like it does in the league table.`,
      },
    },
    minimumGames,
    commanderSuggestions: buildPlayerCommanderPickSuggestions(playerName, games, gameRecords, players, commanders),
  }
}

function describePace(playedGames: ProcessedGame[], remainingGames: number, finished: boolean) {
  const times = playedGames.map((game) => new Date(game.date).getTime()).filter(Number.isFinite)
  const weeks = times.length > 0
    ? Math.max(1, Math.round(((finished ? Math.max(...times) : Date.now()) - Math.min(...times)) / WEEK_MS))
    : 1
  const played = `${plural(playedGames.length, 'game')} in ${plural(weeks, 'week')} so far`
  return finished ? `${played}.` : `${played}; at the recent pace about ${remainingGames} more.`
}

function describePerformance(
  playerName: string,
  playedGames: ProcessedGame[],
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
  seasons: LeagueSeasonRange[],
  currentPoints: number,
  expectedPoints: number | null,
) {
  const seasonAverages = seasons.flatMap((season) => {
    const records = playedGames
      .filter((game) => {
        const time = new Date(game.date).getTime()
        return time >= season.startMs && time <= season.endMs
      })
      .map((game) => gameRecords[playerName][game.gameId])
    return records.length > 0 ? [`${season.label}: ${formatAveragePoints(averagePoints(records))}`] : []
  })
  const played = seasonAverages.length > 1
    ? `Points per game: ${seasonAverages.join(', ')}`
    : `Points per game so far: ${formatAveragePoints(currentPoints)}`
  return expectedPoints === null
    ? `${played}.`
    : `${played}; about ${formatAveragePoints(expectedPoints)} expected from here on.`
}

function averagePoints(records: PlayerGameRecord[]) {
  return records.length > 0 ? records.reduce((sum, record) => sum + record.finalPoints, 0) / records.length : 0
}

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

function formatDay(timeMs: number) {
  return new Date(timeMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: LEAGUE_TIME_ZONE })
}
