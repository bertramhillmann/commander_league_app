import type { PlayerGameRecord, ProcessedGame } from '~/composables/useLeagueState'
import { getCommanderTierFromMMR, type CommanderMMRTier } from '~/composables/useCommanderMMR'

export interface PlacementTimelinePoint {
  gameId: string
  dateMs: number
  dateLabel: string
  placement: number
  playerCount: number
  gamesWithCommander: number
  tier: CommanderMMRTier
  tierLabel: string
  tierChange: 'rise' | 'drop' | null
  projectedTier: CommanderMMRTier | null
  projectedTierLabel: string | null
}

export interface CommanderMMRTimelinePoint {
  gameId: string
  dateMs: number
  dateLabel: string
  mmr: number
  delta: number
  tier: CommanderMMRTier
  tierLabel: string
  tierChange: "rise" | "drop" | null
}

export interface PlacementTimelineRange {
  startGameId: string
  endGameId: string
  startLabel: string
  endLabel: string
}

interface CommanderTimelines {
  timeline: PlacementTimelinePoint[]
  mmrTimeline: CommanderMMRTimelinePoint[]
}

export function buildPlayerCommanderTimelines(
  games: ProcessedGame[],
  records: Record<string, PlayerGameRecord>,
) {
  const byCommander = new Map<string, CommanderTimelines>()
  for (const game of games) {
    const record = records[game.gameId]
    if (!record) continue
    let charts = byCommander.get(record.commander)
    if (!charts) {
      charts = { timeline: [], mmrTimeline: [] }
      byCommander.set(record.commander, charts)
    }
    appendGame(charts.timeline, game, record, charts.mmrTimeline)
  }
  return byCommander
}

export function buildCommanderPlacementTimeline(
  games: ProcessedGame[],
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
  playerName: string,
  commanderName: string,
): PlacementTimelinePoint[] {
  const timeline: PlacementTimelinePoint[] = []
  const records = gameRecords[playerName]
  for (const game of games) {
    const record = records?.[game.gameId]
    if (record?.commander === commanderName) appendGame(timeline, game, record)
  }
  return timeline
}

const gameDateFormatter = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
})

function appendGame(
  timeline: PlacementTimelinePoint[],
  game: ProcessedGame,
  record: PlayerGameRecord,
  mmrTimeline?: CommanderMMRTimelinePoint[],
) {
  const tier = getCommanderTierFromMMR(record.commanderMMRAfter)
  const previous = timeline.at(-1)?.tier
  const change = previous ? COMMANDER_MMR_TIER_RANK[previous] - COMMANDER_MMR_TIER_RANK[tier] : 0
  const tierChange: PlacementTimelinePoint['tierChange'] = change > 0 ? 'rise' : change < 0 ? 'drop' : null
  const date = new Date(game.date)
  const common = {
    gameId: game.gameId,
    dateMs: date.getTime(),
    dateLabel: Number.isNaN(date.getTime()) ? 'Invalid Date' : gameDateFormatter.format(date),
    tier,
    tierLabel: commanderMmrTierLabel(tier),
    tierChange,
  }
  timeline.push({
    ...common,
    placement: record.placement,
    playerCount: record.playerCount,
    gamesWithCommander: timeline.length + 1,
    projectedTier: null,
    projectedTierLabel: null,
  })
  mmrTimeline?.push({
    ...common,
    mmr: record.commanderMMRAfter,
    delta: record.commanderMMRDelta,
  })
}

const COMMANDER_MMR_TIER_RANK: Record<CommanderMMRTier, number> = {
  god: 0,
  legend: 1,
  diamond: 2,
  platinum: 3,
  gold: 4,
  silver: 5,
  bronze: 6,
  trash: 7,
}

function commanderMmrTierLabel(tier: CommanderMMRTier) {
  return tier.charAt(0).toUpperCase() + tier.slice(1)
}
