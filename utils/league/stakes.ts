import {
  buildLeagueStandings,
  getCommanderId,
  type CommanderState,
  type PlayerGameRecord,
  type PlayerState,
  type ProcessedGame,
} from '~/utils/league/engine'
import {
  calculateCommanderMMRChanges,
  getCommanderTierFromMMR,
  getInitialCommanderMMR,
  type CommanderMMRTier,
} from '~/composables/useCommanderMMR'
import { computeGamePoints } from '~/utils/placements'
import { placementShares } from '~/utils/winRate'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatPlayerName } from '~/utils/playerNames'
import type { LeagueSettingsDocument } from '~/utils/leagueSettings'

/**
 * What one game at the table is worth to a player (the chat's @stakes): for every place they
 * could finish, the change of their commander's MMR and their rank in the league table.
 *
 * The game is played out once per place through the same code the league uses: points,
 * the commander MMR duels, and the full standings with the game added. The other players
 * fill the remaining places in the order of their commanders' MMR, strongest first.
 */

/** One seat at the table: the player's name and the commander the league records for it. */
export interface StakeSeat {
  name: string
  commander: string
}

export interface StakeOpponent {
  name: string
  commander: string
  mmr: number
}

export interface StakeOutcome {
  placement: number
  points: number
  mmrAfter: number
  mmrDelta: number
  tierAfter: CommanderMMRTier
  rating: number
  /** 0 when the player is not in the table (dormant). */
  rank: number
}

export interface GameStakes {
  /** The player's league name. */
  you: string
  commander: string
  mmr: number
  tier: CommanderMMRTier
  /** Now; null before the player's first game. */
  rank: number | null
  rating: number | null
  /** Players in the table after the game. */
  totalPlayers: number
  /** The others, strongest commander first: the order they are assumed to finish in. */
  opponents: StakeOpponent[]
  /** First place first. */
  outcomes: StakeOutcome[]
}

export interface GameStakesInput {
  /** The player's seat name, as the table has it. */
  you: string
  seats: StakeSeat[]
  games: ProcessedGame[]
  gameRecords: Record<string, Record<string, PlayerGameRecord>>
  players: Record<string, PlayerState>
  commanders: Record<string, CommanderState>
  settings?: LeagueSettingsDocument | null
  isDormant: (name: string) => boolean
  now?: number
}

const STAKE_GAME_ID = 'stake'

export async function buildGameStakes(input: GameStakesInput): Promise<GameStakes | null> {
  const leagueNames = new Map(Object.keys(input.players).map((name) => [normalizeDeckIdentityKey(name), name]))
  // Table names are shown in capitals; a newcomer is recorded under the formatted name.
  const leagueName = (name: string) => leagueNames.get(normalizeDeckIdentityKey(name)) ?? formatPlayerName(name.toLowerCase())
  const mmrOf = (name: string, commander: string) => input.commanders[getCommanderId(name, commander)]?.mmr ?? getInitialCommanderMMR()

  const seats = input.seats.map((seat) => {
    const name = leagueName(seat.name)
    return { name, commander: seat.commander, mmr: mmrOf(name, seat.commander) }
  })
  const youKey = normalizeDeckIdentityKey(input.you)
  const yourSeat = seats.findIndex((seat) => normalizeDeckIdentityKey(seat.name) === youKey)
  if (yourSeat < 0) return null
  const you = seats[yourSeat]!
  const others = seats
    .map((seat, index) => ({ ...seat, index }))
    .filter((seat) => seat.index !== yourSeat)
    .sort((left, right) => right.mmr - left.mmr || left.name.localeCompare(right.name))

  const standingsOf = (players: Record<string, PlayerState>, games: ProcessedGame[], gameRecords: GameStakesInput['gameRecords']) => {
    const active = buildLeagueStandings(players, input.settings, { games, gameRecords })
      .filter((entry) => !input.isDormant(entry.name))
    const at = active.findIndex((entry) => entry.name === you.name)
    return { total: active.length, rank: at + 1, rating: active[at]?.totalScore ?? null }
  }
  const now = standingsOf(input.players, input.games, input.gameRecords)

  const outcomes: StakeOutcome[] = []
  let totalPlayers = now.total
  for (let placement = 1; placement <= seats.length; placement++) {
    // Let the page breathe: every outcome rebuilds the whole league table.
    if (placement > 1) await new Promise<void>((resolve) => setTimeout(resolve, 0))

    const placements = new Map<number, number>([[yourSeat, placement]])
    let next = 1
    for (const other of others) {
      if (next === placement) next++
      placements.set(other.index, next++)
    }
    const placed = computeGamePoints(seats.map((seat, index) => ({ ...seat, placement: placements.get(index)! })))
    const shares = placementShares(placed)
    const changes = new Map(calculateCommanderMMRChanges(placed.map((seat, index) => ({
      commanderId: String(index),
      commanderName: seat.commander,
      currentMMR: seat.mmr,
      placement: seat.placement,
    }))).map((change) => [change.commanderId, change]))

    const game: ProcessedGame = {
      gameId: STAKE_GAME_ID,
      date: new Date(input.now ?? Date.now()),
      week: 0,
      players: placed.map((seat) => ({
        name: seat.name,
        commander: seat.commander,
        placement: seat.placement,
        points: seat.points,
        lPoints: seat.lPoints,
        eliminations: null,
        commanderCasts: null,
      })),
    }
    const gameRecords = { ...input.gameRecords }
    const players = { ...input.players }
    for (const [index, seat] of placed.entries()) {
      const change = changes.get(String(index))
      const record: PlayerGameRecord = {
        gameId: STAKE_GAME_ID,
        playerName: seat.name,
        commander: seat.commander,
        placement: seat.placement,
        placementShare: shares.get(seat.placement) ?? 1,
        basePoints: seat.points,
        lPoints: seat.lPoints,
        finalPoints: seat.points,
        ratingBefore: 0,
        ratingAfter: 0,
        commanderMMRBefore: seat.mmr,
        commanderMMRAfter: change?.newMMR ?? seat.mmr,
        commanderMMRDelta: change?.delta ?? 0,
        rankBefore: 0,
        rankAfter: 0,
        playerCount: placed.length,
      }
      gameRecords[seat.name] = { ...gameRecords[seat.name], [STAKE_GAME_ID]: record }
      const before = players[seat.name] ?? {
        name: seat.name, totalPoints: 0, totalLPoints: 0, totalBasePoints: 0, baseWins: 0, draws: 0, gamesPlayed: 0, wins: 0, commanderTiers: {},
      }
      players[seat.name] = {
        ...before,
        totalPoints: before.totalPoints + seat.points,
        totalLPoints: before.totalLPoints + seat.lPoints,
        totalBasePoints: before.totalBasePoints + seat.points,
        gamesPlayed: before.gamesPlayed + 1,
      }
    }

    const after = standingsOf(players, [...input.games, game], gameRecords)
    totalPlayers = after.total
    const change = changes.get(String(yourSeat))
    const mmrAfter = change?.newMMR ?? you.mmr
    outcomes.push({
      placement,
      points: placed[yourSeat]!.points,
      mmrAfter,
      mmrDelta: mmrAfter - you.mmr,
      tierAfter: getCommanderTierFromMMR(mmrAfter),
      rating: after.rating ?? 0,
      rank: after.rank,
    })
  }

  return {
    you: you.name,
    commander: you.commander,
    mmr: you.mmr,
    tier: getCommanderTierFromMMR(you.mmr),
    rank: now.rank || null,
    rating: now.rating,
    totalPlayers,
    opponents: others.map(({ name, commander, mmr }) => ({ name, commander, mmr })),
    outcomes,
  }
}
