import { computeGamePoints } from '~/utils/placements'
import { getMissedGameLoosterPoints, roundLoosterPoints } from '~/utils/loosterPoints'
import { formatPlayerName } from '~/utils/playerNames'
import { leagueDayOf } from '~/utils/timeZone'
import { isPaperGame, onlineGameLengthMs, type GameDocumentPlayStats } from '~/utils/gameTypes'
import { commanderIdentityName, normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { countWinsAndDraws, isDrawnWin, placementShares } from '~/utils/winRate'
import {
  buildLeagueSeasonRanges,
  getResolvedLeagueSettings,
  hasActiveSeasons,
  playerSeasonScore,
  ratingExceptionsFor,
  setRuntimeLeagueSettings,
  type LeagueSeasonRange,
  type LeagueSettingsDocument,
} from '~/utils/leagueSettings'
import type { CommanderTitleId } from '~/utils/titles'
import {
  calculateCommanderMMRChanges,
  getCommanderTierFromMMR,
  getInitialCommanderMMR,
  type CommanderMMRTier,
} from '~/composables/useCommanderMMR'
import type { GameComment } from '~/utils/gameComments'
import {
  calculatePlayerRatings,
  calculatePlayerRatingTiebreakers,
  calculatePlayerRatingValues,
  comparePlayerRatingTiebreaks,
  type PlayerRatingOptions,
  type PlayerRatingResult,
  type PlayerRatingTiebreak,
} from '~/composables/usePlayerRating'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ProcessedGamePlayer {
  name: string
  commander: string
  placement: number
  points: number
  lPoints: number
  eliminations: number | null
  commanderCasts: number | null
  decklist?: {
    deckId: string
    name: string
    owner: string
    url: string
    cards: {
      name: string
      quantity: number
      categories: string[]
    }[]
  } | null
}

export interface ProcessedGame {
  gameId: string
  date: string | Date
  week: number
  hidden?: boolean
  players: ProcessedGamePlayer[]
  /** Played on paper and entered by hand (see isPaperGame). */
  paper?: boolean
  /** Games played on the online table: how long they lasted (see onlineGameLengthMs) and how many turns. */
  lengthMs?: number | null
  turns?: number | null
  /** Commentary the players wrote before the game was saved. */
  comments?: GameComment[]
}

export interface PlayerGameRecord {
  gameId: string
  playerName: string
  commander: string
  placement: number
  /** Players who finished on this placement, this one included (1 = alone, 2+ = a draw). */
  placementShare: number
  basePoints: number
  lPoints: number
  lPointModifier?: LPointModifierResult | null
  finalPoints: number
  ratingBefore: number
  ratingAfter: number
  commanderMMRBefore: number
  commanderMMRAfter: number
  commanderMMRDelta: number
  rankBefore: number
  rankAfter: number
  playerCount: number
}

export interface LPointModifierResult {
  enabled: boolean
  baseLPoints: number
  adjustedLPoints: number
  multiplier: number
  percent: number
  playerRatingBefore: number
  podAveragePlayerRating: number
  commanderMmrBefore: number
  podAverageCommanderMmr: number
  combinedRatio: number
  reason: 'stronger_pod' | 'weaker_pod' | 'neutral_pod'
}

export interface PlayerState {
  name: string
  totalPoints: number
  totalLPoints: number
  totalBasePoints: number
  /** Outright wins: a shared 1st place (a draw) is neither a win nor a loss. */
  baseWins: number
  /** Games with a shared 1st place; left out of the win rate. */
  draws: number
  gamesPlayed: number
  wins: number
  /** Current MMR tier for every commander this player has played (keys = commander names). */
  commanderTiers: Record<string, CommanderMMRTier>
}

export type CommanderTitleSelectionMap = Record<string, Record<string, CommanderTitleId>>

export interface CommanderState {
  id: string
  playerName: string
  name: string
  totalPoints: number
  totalBasePoints: number
  totalLPoints: number
  gamesPlayed: number
  wins: number
  uniquePlayers: string[]
  mmr: number
  tier: CommanderMMRTier
}

/** A deck's rating state belongs to its owner, never to a commander name globally. */
export function getCommanderId(playerName: string, commanderName: string) {
  return `${normalizeDeckIdentityKey(playerName)}_${normalizeDeckIdentityKey(commanderName)}`
}

export interface LeagueStanding {
  name: string
  /** The player's rating: the value the league is ranked by. */
  totalScore: number
  rank: number
  playerRating?: number
  provisional?: boolean
  ratingBreakdown?: PlayerRatingResult['breakdown']
  totalPoints: number
  gamesPlayed: number
  baseWins: number
  /** Shared 1st places: neither wins nor losses. */
  draws: number
  avgPerGame: number
  totalLPoints: number
  /** Average points per configured season (null = no games / not started). */
  seasonScores: Array<number | null>
}

export interface LeagueSnapshotEntry {
  rank: number
  totalScore: number
}

export interface PlayerCommanderMetrics {
  plays: number
  first: number
  second: number
  last: number
  winRate: number
  avgBasePoints: number
  avgPlacement: number
  bestGame: number
  totalBasePoints: number
  totalFinalPoints: number
  totalLPoints: number
  totalLosses: number
}

export interface PlayerCommanderPerformanceEdgeMetrics {
  withGames: number
  withoutGames: number
  withAvg: number
  withoutAvg: number
  rawEdge: number
  weightedEdge: number
  confidence: number
  pickRate: number
  importanceScore: number
  hasLowCommanderSample: boolean
  hasLowPoolSample: boolean
  isReliable: boolean
}

function createEmptyPlayerState(name: string): PlayerState {
  return {
    name,
    totalPoints: 0,
    totalLPoints: 0,
    totalBasePoints: 0,
    baseWins: 0,
    draws: 0,
    gamesPlayed: 0,
    wins: 0,
    commanderTiers: {},
  }
}

function calculateLPointModifier(
  placement: number,
  baseLPoints: number,
  playerRatingBefore: number,
  podAveragePlayerRating: number,
  commanderMmrBefore: number,
  podAverageCommanderMmr: number,
  enabled: boolean,
): LPointModifierResult | null {
  if (!enabled || placement <= 1 || baseLPoints <= 0) return null

  const safePlayerAverage = podAveragePlayerRating > 0 ? podAveragePlayerRating : 1
  const safeCommanderAverage = podAverageCommanderMmr > 0 ? podAverageCommanderMmr : 1
  const playerRatio = playerRatingBefore / safePlayerAverage
  const commanderRatio = commanderMmrBefore / safeCommanderAverage
  const combinedRatio = (playerRatio + commanderRatio) / 2

  let percent = 0
  let reason: LPointModifierResult['reason'] = 'neutral_pod'

  if (combinedRatio < 1) {
    percent = Math.min(100, ((1 - combinedRatio) / 0.5) * 100)
    reason = 'stronger_pod'
  } else if (combinedRatio > 1) {
    percent = -Math.min(100, ((combinedRatio - 1) / 1) * 100)
    reason = 'weaker_pod'
  }

  const multiplier = Math.max(0, 1 + (percent / 100))
  const adjustedLPoints = roundLoosterPoints(baseLPoints * multiplier)

  return {
    enabled,
    baseLPoints,
    adjustedLPoints,
    multiplier,
    percent,
    playerRatingBefore,
    podAveragePlayerRating,
    commanderMmrBefore,
    podAverageCommanderMmr,
    combinedRatio,
    reason,
  }
}

export function compareGameIdsAscending(a: string, b: string) {
  const aNum = extractGameIdNumber(a)
  const bNum = extractGameIdNumber(b)
  if (aNum !== bNum) return aNum - bNum
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
}

export function compareGamesChronological(
  a: Pick<ProcessedGame, 'date' | 'gameId'>,
  b: Pick<ProcessedGame, 'date' | 'gameId'>,
) {
  const dateDiff = gameDayValue(a.date) - gameDayValue(b.date)
  if (dateDiff !== 0) return dateDiff
  return compareGameIdsAscending(a.gameId, b.gameId)
}

export function compareGamesForDisplay(
  a: Pick<ProcessedGame, 'date' | 'gameId'>,
  b: Pick<ProcessedGame, 'date' | 'gameId'>,
) {
  const dateDiff = gameDayValue(b.date) - gameDayValue(a.date)
  if (dateDiff !== 0) return dateDiff
  return compareGameIdsAscending(b.gameId, a.gameId)
}

// ─── Seasons ──────────────────────────────────────────────────────────────────

export interface SeasonAverageCache {
  active: boolean
  /** The running season counts as over (the "At League's End" view). */
  endsNow?: boolean
  seasons: LeagueSeasonRange[]
  timestampByGameId: Map<string, number | null>
  /** For the seasons an admin excepted per player. */
  settings?: ReturnType<typeof getResolvedLeagueSettings>
}

function buildSeasonAverageCache(
  games: ProcessedGame[],
  resolvedSettings: ReturnType<typeof getResolvedLeagueSettings>,
  endsNow = false,
): SeasonAverageCache {
  const active = hasActiveSeasons(resolvedSettings.seasons)
  return {
    active,
    endsNow,
    settings: resolvedSettings,
    seasons: active ? buildLeagueSeasonRanges(resolvedSettings.seasons) : [],
    timestampByGameId: active
      ? new Map(games.map((game) => {
        const timestamp = new Date(game.date).getTime()
        return [game.gameId, Number.isNaN(timestamp) ? null : timestamp] as const
      }))
      : new Map(),
  }
}

/**
 * Each configured season's score (average points per game; 0 for a finished season
 * below the minimum games, see playerSeasonScore). Informational, not used for ranking.
 */
export function calculatePlayerSeasonAverages(
  playerName: string,
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
  cache: SeasonAverageCache,
  referenceDate = new Date(),
) {
  if (!cache.active) return [] as Array<number | null>

  const referenceMs = referenceDate.getTime()
  const timedRecords = Object.values(gameRecords[playerName] ?? {}).flatMap((record) => {
    const timestamp = cache.timestampByGameId.get(record.gameId)
    return timestamp === null || timestamp === undefined ? [] : [{ timestamp, points: record.finalPoints }]
  })
  const firstGameMs = timedRecords.length > 0
    ? Math.min(...timedRecords.map((record) => record.timestamp))
    : null
  const excepted = new Set(ratingExceptionsFor(cache.settings, playerName).seasons)

  return cache.seasons.map((season) => playerSeasonScore(
    timedRecords
      .filter((record) => record.timestamp >= season.startMs && record.timestamp <= season.endMs)
      .map((record) => record.points),
    season,
    referenceMs,
    firstGameMs,
    cache.endsNow,
    excepted.has(season.index + 1),
  ))
}

// ─── Player / commander metrics ───────────────────────────────────────────────

export function getPlayerCommanderRecords(
  playerName: string,
  commanderName: string,
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
) {
  return Object.values(gameRecords[playerName] ?? {}).filter((record) => record.commander === commanderName)
}

export function getPlayerCommanderMetrics(
  playerName: string,
  commanderName: string,
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
): PlayerCommanderMetrics | null {
  const records = getPlayerCommanderRecords(playerName, commanderName, gameRecords)
  if (records.length === 0) return null

  const plays = records.length
  const first = records.filter((record) => record.placement === 1).length
  const second = records.filter((record) => record.placement === 2).length
  const last = records.filter((record) => record.placement === record.playerCount).length
  const totalBasePoints = round3(records.reduce((sum, record) => sum + record.basePoints, 0))
  const totalFinalPoints = round3(records.reduce((sum, record) => sum + record.finalPoints, 0))
  const totalLPoints = roundLoosterPoints(records.reduce((sum, record) => sum + record.lPoints, 0))
  const totalLosses = records.filter((record) => record.basePoints === 0).length
  const avgBasePoints = plays > 0 ? round3(totalBasePoints / plays) : 0
  const avgPlacement = plays > 0
    ? Math.round((records.reduce((sum, record) => sum + record.placement, 0) / plays) * 100) / 100
    : 0
  const bestGame = Math.max(...records.map((record) => record.basePoints), 0)
  const winRate = plays > 0 ? Math.round((first / plays) * 100) : 0

  return {
    plays,
    first,
    second,
    last,
    winRate,
    avgBasePoints,
    avgPlacement,
    bestGame,
    totalBasePoints,
    totalFinalPoints,
    totalLPoints,
    totalLosses,
  }
}

/**
 * Converts a finishing placement into a normalized 0..1 score so games with
 * different player counts can be compared on the same scale.
 */
function getNormalizedPlacementScore(placement: number, playerCount: number) {
  if (playerCount <= 1) return 0
  return (playerCount - placement) / (playerCount - 1)
}

function getAverageNormalizedPlacement(records: PlayerGameRecord[]) {
  if (records.length === 0) return 0
  const total = records.reduce(
    (sum, record) => sum + getNormalizedPlacementScore(record.placement, record.playerCount),
    0,
  )
  return total / records.length
}

/** Shrinks a sample toward neutral as long as the sample is still small. */
function getSampleConfidence(sampleSize: number, k = 8) {
  if (sampleSize <= 0) return 0
  return sampleSize / (sampleSize + k)
}

/**
 * Calculates a player's commander edge versus the rest of their commander
 * pool using normalized placement and two-sided confidence shrinkage.
 */
export function getPlayerCommanderPerformanceEdgeMetrics(
  playerName: string,
  commanderName: string,
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
): PlayerCommanderPerformanceEdgeMetrics | null {
  const allRecords = Object.values(gameRecords[playerName] ?? {})
  if (allRecords.length === 0) return null

  const withRecords = allRecords.filter((record) => record.commander === commanderName)
  const withoutRecords = allRecords.filter((record) => record.commander !== commanderName)
  if (withRecords.length === 0) return null

  const withGames = withRecords.length
  const withoutGames = withoutRecords.length
  const withAvg = getAverageNormalizedPlacement(withRecords)
  const withoutAvg = getAverageNormalizedPlacement(withoutRecords)
  const rawEdge = withAvg - withoutAvg
  const confidence = Math.sqrt(getSampleConfidence(withGames) * getSampleConfidence(withoutGames))
  const weightedEdge = rawEdge * confidence
  const pickRate = allRecords.length > 0 ? withGames / allRecords.length : 0
  const importanceScore = weightedEdge * (0.5 + 0.5 * pickRate)
  const hasLowPoolSample = withoutGames < 5

  return {
    withGames,
    withoutGames,
    withAvg: round3(withAvg),
    withoutAvg: round3(withoutAvg),
    rawEdge: round3(rawEdge),
    weightedEdge: round3(weightedEdge),
    confidence: round3(confidence),
    pickRate: round3(pickRate),
    importanceScore: round3(importanceScore),
    hasLowCommanderSample: withGames < 5,
    hasLowPoolSample,
    isReliable: !hasLowPoolSample,
  }
}

// ─── League replay ────────────────────────────────────────────────────────────

export interface RawLeagueGame {
  gameId: string
  sourceTableId?: string | null
  date: string | Date
  players?: any[]
  playStats?: GameDocumentPlayStats | null
  comments?: GameComment[]
  [key: string]: any
}

export interface SavedCommanderTitle {
  playerName: string
  playerNameKey?: string
  commanderName: string
  commanderNameKey?: string
  selectedTitle: CommanderTitleId
}

export interface LeagueComputationInput {
  rawGames: RawLeagueGame[]
  roster: string[]
  savedCommanderTitles: SavedCommanderTitle[]
  rawSettings: LeagueSettingsDocument | null
}

export interface LeagueComputationResult {
  games: ProcessedGame[]
  players: Record<string, PlayerState>
  commanders: Record<string, CommanderState>
  gameRecords: Record<string, Record<string, PlayerGameRecord>>
  leagueSnapshots: Record<string, Record<string, LeagueSnapshotEntry>>
  commanderTitleSelections: CommanderTitleSelectionMap
}

export interface LeagueComputationOptions {
  onProgress?: (current: number, total: number) => void
  /** Yield to the event loop every N games (0 = never). Only useful on the main thread. */
  yieldEvery?: number
}

/**
 * Replays every game in chronological order and derives the full league state:
 * points, L-points, commander MMR and the per-game Player Rating standings.
 * Pure: it only depends on its input (and the current date for season logic),
 * so it runs unchanged in a Web Worker, on the main thread, or in tests.
 */
export async function computeLeagueState(
  input: LeagueComputationInput,
  options: LeagueComputationOptions = {},
): Promise<LeagueComputationResult> {
  const { rawGames: raw, roster, savedCommanderTitles, rawSettings } = input
  const { onProgress, yieldEvery = 0 } = options
  // Hot paths resolve settings without an explicit argument.
  setRuntimeLeagueSettings(rawSettings)
  const resolvedLeagueSettings = getResolvedLeagueSettings(rawSettings)

  const canonicalPlayerNames = new Map<string, string>()
  for (const playerName of roster) {
    canonicalPlayerNames.set(playerName.trim().toLowerCase(), formatPlayerName(playerName.trim()))
  }

  const normalizePlayerName = (name: string) => {
    const trimmed = name.trim()
    const key = trimmed.toLowerCase()
    const canonical = canonicalPlayerNames.get(key)
    if (canonical) return canonical
    const fallbackName = formatPlayerName(trimmed)
    canonicalPlayerNames.set(key, fallbackName)
    return fallbackName
  }

  const sorted = raw
    .map((game) => ({
      ...game,
      players: (game.players ?? []).map((player: any) => ({
        ...player,
        name: normalizePlayerName(player.name),
        // A second deck for the same commander ("Atraxa (2)") plays the same commander.
        commander: commanderIdentityName(String(player.commander ?? '')),
      })),
    }))
    .sort(compareGamesChronological)
  onProgress?.(0, sorted.length)

  const processedGames: ProcessedGame[] = []
  const playerMap: Record<string, PlayerState> = {}
  const commanderMap: Record<string, CommanderState> = {}
  const recordsMap: Record<string, Record<string, PlayerGameRecord>> = {}
  const snapshotMap: Record<string, Record<string, LeagueSnapshotEntry>> = {}
  const allPlayerNames = new Set<string>(roster.map((n) => formatPlayerName(n.trim())))

  for (const game of sorted) {
    for (const player of game.players ?? []) allPlayerNames.add(player.name)
  }

  for (const playerName of allPlayerNames) {
    playerMap[playerName] = createEmptyPlayerState(playerName)
  }

  const lPointModifierEnabled = resolvedLeagueSettings.playerRating.lPointMmrModifier.enabled
  // Standings are unchanged between one game's "after" and the next game's "before",
  // so the previous ranking is reused instead of being recomputed.
  let previousRankAfterList: LeagueRanking[] | null = null

  for (const [gameIndex, game] of sorted.entries()) {
    const playerCount = game.players.length

    const computed = computeGamePoints(game.players) as ProcessedGamePlayer[]
    const shares = placementShares(computed)
    const commanderMMRParticipants = computed.map((player, index) => ({
      participantId: `${player.name}::${player.commander}::${index}`,
      commanderId: getCommanderId(player.name, player.commander),
      commanderName: player.commander,
      currentMMR: commanderMap[getCommanderId(player.name, player.commander)]?.mmr ?? getInitialCommanderMMR(),
      placement: player.placement,
    }))
    const commanderMMRChanges = calculateCommanderMMRChanges(
      commanderMMRParticipants.map((participant) => ({
        commanderId: participant.participantId,
        commanderName: participant.commanderName,
        currentMMR: participant.currentMMR,
        placement: participant.placement,
      })),
    )
    const commanderMMRChangeMap = Object.fromEntries(
      commanderMMRChanges.map((change) => [change.commanderId, change]),
    )
    // A player may bring the same commander twice to one pod; aggregate per deck.
    const commanderMMRAggregateMap: Record<string, { oldMMR: number; delta: number; newMMR: number }> = {}
    for (const participant of commanderMMRParticipants) {
      const participantChange = commanderMMRChangeMap[participant.participantId]
      const existing = commanderMMRAggregateMap[participant.commanderId] ?? {
        oldMMR: participant.currentMMR,
        delta: 0,
        newMMR: participant.currentMMR,
      }
      existing.delta += participantChange?.delta ?? 0
      existing.newMMR = existing.oldMMR + existing.delta
      commanderMMRAggregateMap[participant.commanderId] = existing
    }

    const rankBeforeList = previousRankAfterList ?? buildLeagueRankings(
      playerMap,
      rawSettings,
      { games: processedGames, gameRecords: recordsMap },
    )
    const rankBeforeMap: Record<string, number> = {}
    const scoreBeforeMap: Record<string, number> = {}
    for (const p of game.players) {
      const entry = rankBeforeList.find((pl) => pl.name === p.name)
      rankBeforeMap[p.name] = entry?.rank ?? (rankBeforeList.length + 1)
      scoreBeforeMap[p.name] = entry?.totalScore ?? 0
    }
    const podAveragePlayerRating = game.players.length > 0
      ? game.players.reduce((sum: number, player: any) => sum + (scoreBeforeMap[player.name] ?? 0), 0) / game.players.length
      : 0
    const podAverageCommanderMmr = commanderMMRParticipants.length > 0
      ? commanderMMRParticipants.reduce((sum, participant) => sum + participant.currentMMR, 0) / commanderMMRParticipants.length
      : 0

    for (const [playerIndex, p] of computed.entries()) {
      const finalPoints = p.points
      const commanderMMRParticipantId = commanderMMRParticipants[playerIndex]?.participantId
      const commanderMMRChange = commanderMMRParticipantId
        ? commanderMMRChangeMap[commanderMMRParticipantId]
        : undefined
      const lPointModifier = calculateLPointModifier(
        p.placement,
        p.lPoints,
        scoreBeforeMap[p.name] ?? 0,
        podAveragePlayerRating,
        commanderMMRChange?.oldMMR ?? getInitialCommanderMMR(),
        podAverageCommanderMmr,
        lPointModifierEnabled,
      )
      const adjustedLPoints = lPointModifier?.adjustedLPoints ?? p.lPoints
      computed[playerIndex] = { ...p, lPoints: adjustedLPoints }

      if (!playerMap[p.name]) playerMap[p.name] = createEmptyPlayerState(p.name)

      const commanderId = getCommanderId(p.name, p.commander)
      if (!commanderMap[commanderId]) {
        const initialCommanderMMR = getInitialCommanderMMR()
        commanderMap[commanderId] = {
          id: commanderId,
          playerName: p.name,
          name: p.commander,
          totalPoints: 0,
          totalBasePoints: 0,
          totalLPoints: 0,
          gamesPlayed: 0,
          wins: 0,
          uniquePlayers: [],
          mmr: initialCommanderMMR,
          tier: getCommanderTierFromMMR(initialCommanderMMR),
        }
      }

      if (!recordsMap[p.name]) recordsMap[p.name] = {}
      recordsMap[p.name][game.gameId] = {
        gameId: game.gameId,
        playerName: p.name,
        commander: p.commander,
        placement: p.placement,
        placementShare: shares.get(p.placement) ?? 1,
        basePoints: p.points,
        lPoints: adjustedLPoints,
        lPointModifier,
        finalPoints,
        ratingBefore: scoreBeforeMap[p.name] ?? 0,
        ratingAfter: 0,
        commanderMMRBefore: commanderMMRChange?.oldMMR ?? getInitialCommanderMMR(),
        commanderMMRAfter: commanderMMRChange?.newMMR ?? getInitialCommanderMMR(),
        commanderMMRDelta: commanderMMRChange?.delta ?? 0,
        rankBefore: rankBeforeMap[p.name] ?? 0,
        rankAfter: 0,
        playerCount,
      }

      const ps = playerMap[p.name]
      ps.totalPoints = round3(ps.totalPoints + finalPoints)
      ps.totalLPoints = roundLoosterPoints(ps.totalLPoints + adjustedLPoints)
      ps.totalBasePoints = round3(ps.totalBasePoints + p.points)
      if (p.placement === 1) {
        // A shared 1st place is a draw: neither a win nor a loss.
        if (isDrawnWin({ placement: p.placement, placementShare: shares.get(p.placement) })) {
          ps.draws++
        } else {
          ps.baseWins++
          ps.wins++
        }
      }
      ps.gamesPlayed++

      const cs = commanderMap[commanderId]
      cs.totalPoints = round3(cs.totalPoints + finalPoints)
      cs.totalBasePoints = round3(cs.totalBasePoints + p.points)
      cs.totalLPoints = roundLoosterPoints(cs.totalLPoints + adjustedLPoints)
      cs.gamesPlayed++
      if (p.placement === 1) cs.wins++
      if (!cs.uniquePlayers.includes(p.name)) cs.uniquePlayers.push(p.name)
      cs.mmr = commanderMMRAggregateMap[commanderId]?.newMMR ?? cs.mmr
      cs.tier = getCommanderTierFromMMR(cs.mmr)
      ps.commanderTiers[p.commander] = cs.tier
    }

    const missedGameLPoints = getMissedGameLoosterPoints(playerCount)
    if (missedGameLPoints > 0) {
      const participants = new Set(computed.map((player) => player.name))
      for (const playerName of allPlayerNames) {
        if (participants.has(playerName)) continue
        if (!playerMap[playerName]) playerMap[playerName] = createEmptyPlayerState(playerName)
        playerMap[playerName].totalLPoints = roundLoosterPoints(playerMap[playerName].totalLPoints + missedGameLPoints)
      }
    }

    const processedGame: ProcessedGame = {
      gameId: game.gameId,
      date: game.date,
      week: isoWeek(new Date(game.date)),
      players: computed,
      paper: isPaperGame(game),
      ...(game.playStats ? { lengthMs: onlineGameLengthMs(game.playStats), turns: game.playStats.turns ?? null } : {}),
      ...(game.comments?.length ? { comments: game.comments } : {}),
    }
    processedGames.push(processedGame)
    const rankAfterList = buildLeagueRankings(
      playerMap,
      rawSettings,
      { games: processedGames, gameRecords: recordsMap },
    )
    previousRankAfterList = rankAfterList
    snapshotMap[game.gameId] = Object.fromEntries(
      rankAfterList.map((entry) => [
        entry.name,
        { rank: entry.rank, totalScore: entry.totalScore },
      ]),
    )
    for (const p of computed) {
      recordsMap[p.name][game.gameId].ratingAfter = snapshotMap[game.gameId][p.name]?.totalScore ?? 0
      recordsMap[p.name][game.gameId].rankAfter = snapshotMap[game.gameId][p.name]?.rank ?? 0
    }

    onProgress?.(gameIndex + 1, sorted.length)
    if (yieldEvery > 0 && (gameIndex + 1) % yieldEvery === 0) {
      await yieldToEventLoop()
    }
  }

  return {
    games: [...processedGames].sort(compareGamesForDisplay),
    players: playerMap,
    commanders: commanderMap,
    gameRecords: recordsMap,
    leagueSnapshots: snapshotMap,
    commanderTitleSelections: savedCommanderTitles.reduce<CommanderTitleSelectionMap>((acc, entry) => {
      const playerKey = entry.playerNameKey ?? normalizeDeckIdentityKey(entry.playerName)
      const commanderKey = entry.commanderNameKey ?? normalizeDeckIdentityKey(entry.commanderName)
      if (!acc[playerKey]) acc[playerKey] = {}
      acc[playerKey][commanderKey] = entry.selectedTitle
      return acc
    }, {}),
  }
}

function round3(n: number): number {
  return n
}

function yieldToEventLoop() {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })
}

function isoWeek(date: Date): number {
  // The calendar day the game counts for (German time), whatever the zone of the machine.
  const d = new Date(`${leagueDayOf(date)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7))
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
}

// ─── Standings ────────────────────────────────────────────────────────────────

export interface StandingsContext {
  games: ProcessedGame[]
  gameRecords: Record<string, Record<string, PlayerGameRecord>>
}

export function buildLeagueStandings(
  playerMap: Record<string, PlayerState>,
  settings?: LeagueSettingsDocument | null,
  context?: StandingsContext,
  /** E.g. the "At League's End" view, or the colour rule's penalty. */
  ratingOptions: PlayerRatingOptions = {},
): LeagueStanding[] {
  const resolvedSettings = getResolvedLeagueSettings(settings)
  const gameRecords = context?.gameRecords ?? {}
  const ratingStates = buildPlayerRatingStatesFromRecords(playerMap, gameRecords)
  const playerRatings = context
    ? calculatePlayerRatings(ratingStates, gameRecords, context.games, settings, ratingOptions)
    : null
  const seasonCache = buildSeasonAverageCache(context?.games ?? [], resolvedSettings, ratingOptions.atLeagueEnd)

  const standings = Object.values(playerMap)
    .map((player) => {
      const ratingResult = playerRatings?.[player.name]
      return {
        name: player.name,
        totalScore: ratingResult?.rating ?? 0,
        rank: 0,
        playerRating: ratingResult?.rating,
        provisional: ratingResult?.provisional ?? false,
        ratingBreakdown: ratingResult?.breakdown,
        totalPoints: player.totalPoints,
        gamesPlayed: player.gamesPlayed,
        baseWins: player.baseWins,
        draws: player.draws,
        avgPerGame: player.gamesPlayed > 0 ? player.totalPoints / player.gamesPlayed : 0,
        totalLPoints: player.totalLPoints,
        seasonScores: calculatePlayerSeasonAverages(player.name, gameRecords, seasonCache),
      }
    })
    .sort(compareStandingEntries)

  return breakRatingTies(standings, (names) => context
    ? calculatePlayerRatingTiebreakers(names, ratingStates, gameRecords, context.games, settings, undefined, ratingOptions)
    : {})
    .map((player, index) => ({ ...player, rank: index + 1 }))
}

export interface LeagueRanking {
  name: string
  totalScore: number
  rank: number
}

/** The `name`/`totalScore`/`rank` columns of `buildLeagueStandings`. Used by the per-game replay. */
export function buildLeagueRankings(
  playerMap: Record<string, PlayerState>,
  settings?: LeagueSettingsDocument | null,
  context?: StandingsContext,
): LeagueRanking[] {
  const ratingStates = context ? buildPlayerRatingStatesFromRecords(playerMap, context.gameRecords) : null
  const ratings = context && ratingStates
    ? calculatePlayerRatingValues(ratingStates, context.gameRecords, context.games, settings)
    : null

  const rankings = Object.values(playerMap)
    .map((player) => ({ name: player.name, totalScore: ratings?.[player.name] ?? 0, rank: 0 }))
    .sort(compareStandingEntries)

  return breakRatingTies(rankings, (names) => context && ratingStates
    ? calculatePlayerRatingTiebreakers(names, ratingStates, context.gameRecords, context.games, settings)
    : {})
    .map((player, index) => ({ ...player, rank: index + 1 }))
}

function compareStandingEntries(a: { name: string; totalScore: number }, b: { name: string; totalScore: number }) {
  if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore
  return a.name.localeCompare(b.name)
}

/**
 * Players with the same rating: the one with more average season points leads,
 * then the one with the higher average commander MMR, then the higher win rate.
 * Name order stays the last resort. Tiebreakers are only worked out for ties.
 * Expects entries already sorted by compareStandingEntries.
 */
function breakRatingTies<T extends { name: string; totalScore: number }>(
  sorted: T[],
  tiebreakersFor: (names: string[]) => Record<string, PlayerRatingTiebreak>,
): T[] {
  const tiedNames = sorted
    .filter((entry, index) =>
      sorted[index - 1]?.totalScore === entry.totalScore || sorted[index + 1]?.totalScore === entry.totalScore)
    .map((entry) => entry.name)
  if (tiedNames.length === 0) return sorted
  const tiebreakers = tiebreakersFor(tiedNames)
  return [...sorted].sort((a, b) =>
    (b.totalScore - a.totalScore)
    || comparePlayerRatingTiebreaks(tiebreakers[a.name], tiebreakers[b.name])
    || a.name.localeCompare(b.name))
}

function buildPlayerRatingStatesFromRecords(
  playerMap: Record<string, PlayerState>,
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
) {
  return Object.fromEntries(
    Object.keys(playerMap).map((playerName) => {
      const records = Object.values(gameRecords[playerName] ?? {})
      const { wins, draws } = countWinsAndDraws(records)
      return [playerName, {
        name: playerName,
        gamesPlayed: records.length,
        baseWins: wins,
        draws,
        totalPoints: records.reduce((sum, record) => sum + record.finalPoints, 0),
      }]
    }),
  ) as Record<string, { name: string; gamesPlayed: number; baseWins: number; draws: number; totalPoints: number }>
}

// Game ids and dates are compared constantly while sorting; parsing them once
// per distinct value keeps sorts cheap. Both caches are bounded by distinct values.
const gameIdNumberCache = new Map<string, number>()
const gameDayValueCache = new Map<string | number, number>()

function extractGameIdNumber(gameId: string) {
  const cached = gameIdNumberCache.get(gameId)
  if (cached !== undefined) return cached
  const match = gameId.match(/\d+/)
  const value = match ? Number(match[0]) : Number.POSITIVE_INFINITY
  gameIdNumberCache.set(gameId, value)
  return value
}

function gameDayValue(date: string | Date) {
  const key = typeof date === 'string' ? date : new Date(date).getTime()
  const cached = gameDayValueCache.get(key)
  if (cached !== undefined) return cached
  const d = new Date(date)
  const value = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  gameDayValueCache.set(key, value)
  return value
}
