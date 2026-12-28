import { formatAveragePoints } from '~/utils/averagePoints'
import { formatPlayerName } from '~/utils/playerNames'
import {
  type CommanderState,
  compareGamesChronological,
  type PlayerGameRecord,
  type PlayerState,
  type ProcessedGame,
} from '~/composables/useLeagueState'

type SuggestionTone = 'rotation' | 'specialize' | 'expand' | 'stability'

interface CommanderSnapshot {
  name: string
  plays: number
  wins: number
  winRate: number
  avgFinalPoints: number
  avgPlacement: number
  recentPlays: number
  recentWins: number
  recentWinRate: number
  recentAvgFinalPoints: number
  recentAvgPlacement: number
}

export interface PlayerSuggestion {
  tone: SuggestionTone
  title: string
  summary: string
  reasons: string[]
}

export interface PlayerCommanderPickSuggestion {
  commander: string
  focus: 'steady' | 'comeback'
  title: string
  summary: string
}

export function buildPlayerSuggestion(
  playerName: string,
  games: ProcessedGame[],
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
  players: Record<string, PlayerState>,
): PlayerSuggestion | null {
  const player = players[playerName]
  if (!player) return null

  const orderedRecords = buildOrderedRecords(playerName, games, gameRecords)
  if (orderedRecords.length === 0) return null

  const recentRecords = orderedRecords.slice(-10)
  const recentCommanderCounts = countCommanders(recentRecords)
  const commanderSnapshots = buildCommanderSnapshots(orderedRecords, recentRecords)
  const overallAvg = round3(orderedRecords.reduce((sum, record) => sum + record.finalPoints, 0) / orderedRecords.length)
  const recentAvg = recentRecords.length > 0
    ? round3(recentRecords.reduce((sum, record) => sum + record.finalPoints, 0) / recentRecords.length)
    : overallAvg
  const overallWinRate = orderedRecords.filter((record) => record.placement === 1).length / orderedRecords.length
  const recentWinRate = recentRecords.length > 0
    ? recentRecords.filter((record) => record.placement === 1).length / recentRecords.length
    : overallWinRate
  const uniqueCommanders = commanderSnapshots.length
  const topPlayedCommander = [...commanderSnapshots].sort((a, b) => b.plays - a.plays || a.name.localeCompare(b.name))[0] ?? null
  const bestCommander = [...commanderSnapshots]
    .filter((snapshot) => snapshot.plays >= 3)
    .sort((a, b) => b.avgFinalPoints - a.avgFinalPoints || a.avgPlacement - b.avgPlacement)[0] ?? null
  const recentMostPickedName = [...recentCommanderCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null
  const recentMostPicked = recentMostPickedName
    ? commanderSnapshots.find((snapshot) => snapshot.name === recentMostPickedName) ?? null
    : null
  const recentUniqueCommanders = recentCommanderCounts.size
  const recentNewCommanderCount = commanderSnapshots
    .filter((snapshot) => snapshot.recentPlays > 0 && snapshot.plays <= 2)
    .length

  const candidates = [
    buildMonoCommanderSuggestion(topPlayedCommander, uniqueCommanders, orderedRecords.length, overallAvg),
    buildOverRotationSuggestion(
      recentUniqueCommanders,
      recentNewCommanderCount,
      recentAvg,
      overallAvg,
      recentWinRate,
      overallWinRate,
      recentRecords.length,
      bestCommander,
    ),
    buildColdCommanderSuggestion(recentMostPicked, bestCommander, overallAvg, overallWinRate, recentRecords.length),
    buildReturnToStrengthSuggestion(
      bestCommander,
      topPlayedCommander,
      recentMostPicked,
      overallAvg,
      uniqueCommanders,
      recentRecords.length,
    ),
    buildExpandPoolSuggestion(topPlayedCommander, bestCommander, uniqueCommanders, overallAvg, orderedRecords.length),
  ].filter((candidate): candidate is { score: number; suggestion: PlayerSuggestion } => candidate !== null)

  if (candidates.length === 0) {
    const anchorCommander = bestCommander ?? topPlayedCommander
    return {
      tone: 'stability',
      title: 'Keep building your most stable line',
      summary: anchorCommander
        ? `${formatPlayerName(anchorCommander.name)} is still your clearest baseline. Use it as the anchor while adjusting around your recent form.`
        : 'Your recent results are fairly balanced, so the best next step is to keep building consistency from game to game.',
      reasons: [
        `Overall average is ${formatAveragePoints(overallAvg)} points per game across ${orderedRecords.length} games.`,
        `Recent form is spread across ${uniqueCommanders} commanders, so there is no single leak dominating the results right now.`,
      ],
    }
  }

  return candidates.sort((a, b) => b.score - a.score)[0]?.suggestion ?? null
}

export function buildPlayerCommanderPickSuggestions(
  playerName: string,
  games: ProcessedGame[],
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
  players: Record<string, PlayerState>,
  commanders: Record<string, CommanderState>,
) {
  const player = players[playerName]
  if (!player) return []

  const orderedRecords = buildOrderedRecords(playerName, games, gameRecords)
  if (orderedRecords.length === 0) return []

  const overallAvg = round3(orderedRecords.reduce((sum, record) => sum + record.finalPoints, 0) / orderedRecords.length)
  const overallWinRate = orderedRecords.filter((record) => record.placement === 1).length / orderedRecords.length
  const recentRecords = orderedRecords.slice(-10)
  const recordsByCommander = groupByCommander(orderedRecords)
  const commanderSnapshots = buildCommanderSnapshots(orderedRecords, recentRecords)
  const coolingOffCommanders = new Set(
    commanderSnapshots
      .filter((snapshot) => isCoolingOffForSuggestions(snapshot, overallAvg, overallWinRate))
      .map((snapshot) => snapshot.name),
  )
  const scored = [...recordsByCommander.entries()]
    .filter(([commander]) => !coolingOffCommanders.has(commander))
    .map(([commander, records]) => buildCommanderPickCandidate(
      commander,
      records,
      orderedRecords,
      overallAvg,
    ))
    .filter((entry): entry is CommanderPickCandidate => Boolean(entry))
    .sort((a, b) => b.score - a.score || a.commander.localeCompare(b.commander))

  return scored.slice(0, 3).map(({ score: _score, ...suggestion }) => suggestion)
}

function isCoolingOffForSuggestions(
  snapshot: CommanderSnapshot,
  overallAvg: number,
  overallWinRate: number,
) {
  if (snapshot.recentPlays < 4) return false

  const selfDecline = snapshot.avgFinalPoints - snapshot.recentAvgFinalPoints
  const recentVsPlayerAvgGap = overallAvg - snapshot.recentAvgFinalPoints
  const winGap = snapshot.winRate - snapshot.recentWinRate
  const recentVsPlayerWinGap = overallWinRate - snapshot.recentWinRate
  const placementDrop = snapshot.recentAvgPlacement - snapshot.avgPlacement

  return selfDecline >= 0.08
    || recentVsPlayerAvgGap >= 0.12
    || winGap >= 0.1
    || recentVsPlayerWinGap >= 0.12
    || placementDrop >= 0.25
}

function buildMonoCommanderSuggestion(
  topPlayedCommander: CommanderSnapshot | null,
  uniqueCommanders: number,
  totalGames: number,
  overallAvg: number,
) {
  if (!topPlayedCommander) return null
  if (totalGames < 6 || uniqueCommanders > 2) return null

  const topShare = topPlayedCommander.plays / totalGames
  if (topShare < 0.8) return null

  return {
    score: 1 + topShare + ((3 - uniqueCommanders) * 0.15),
    suggestion: {
      tone: 'expand',
      title: 'Try out more new commanders',
      summary: `Most of your reps are concentrated on ${formatPlayerName(topPlayedCommander.name)}. Branching out gives you more ways to score and makes you harder to read at the table.`,
      reasons: [
        `${formatPlayerName(topPlayedCommander.name)} accounts for ${Math.round(topShare * 100)}% of your ${totalGames} games so far.`,
        `You have only used ${uniqueCommanders} commander${uniqueCommanders === 1 ? '' : 's'}, so your Commander Diversity factor still has plenty of room to grow.`,
        `Your current baseline is ${formatAveragePoints(overallAvg)} points per game, so new reps can still pay off even before they become top-tier performers.`,
      ],
    },
  }
}

function buildOverRotationSuggestion(
  recentUniqueCommanders: number,
  recentNewCommanderCount: number,
  recentAvg: number,
  overallAvg: number,
  recentWinRate: number,
  overallWinRate: number,
  recentGames: number,
  bestCommander: CommanderSnapshot | null,
) {
  if (recentGames < 6) return null

  const avgDrop = overallAvg - recentAvg
  const winRateDrop = overallWinRate - recentWinRate
  const bestEdge = bestCommander
    ? Math.max(bestCommander.avgFinalPoints - overallAvg, 0) + Math.max(bestCommander.winRate - overallWinRate, 0)
    : 0
  if (recentUniqueCommanders < 3 || recentNewCommanderCount < 2) return null
  if (avgDrop < 0.02 && winRateDrop < 0.04) return null
  if (!bestCommander || bestCommander.plays < 3 || bestEdge < 0.08) return null

  return {
    score: 0.45 + avgDrop + winRateDrop + bestEdge + (recentUniqueCommanders * 0.09) + (recentNewCommanderCount * 0.1),
    suggestion: {
      tone: 'stability',
      title: 'Focus more on your stronger commanders',
      summary: 'You are lowering your win rate by feeding too many recent reps into new commanders. Leaning back into your stronger, more successful commanders should raise both floor and conversion rate.',
      reasons: [
        `Your last ${recentGames} games span ${recentUniqueCommanders} different commanders, with ${recentNewCommanderCount} of them still at two plays or fewer.`,
        `Recent average is ${formatAveragePoints(recentAvg)} versus your overall ${formatAveragePoints(overallAvg)}, and recent win rate is ${Math.round(recentWinRate * 100)}% versus ${Math.round(overallWinRate * 100)}% overall.`,
        `${formatPlayerName(bestCommander.name)} has been one of your stronger commanders at ${formatAveragePoints(bestCommander.avgFinalPoints)} points per game with a ${Math.round(bestCommander.winRate * 100)}% win rate.`,
      ],
    },
  }
}

function buildColdCommanderSuggestion(
  recentMostPicked: CommanderSnapshot | null,
  bestCommander: CommanderSnapshot | null,
  overallAvg: number,
  overallWinRate: number,
  recentGames: number,
) {
  if (!recentMostPicked) return null

  const selfDecline = recentMostPicked.avgFinalPoints - recentMostPicked.recentAvgFinalPoints
  const recentVsPlayerAvgGap = overallAvg - recentMostPicked.recentAvgFinalPoints
  const winGap = recentMostPicked.winRate - recentMostPicked.recentWinRate
  const recentVsPlayerWinGap = overallWinRate - recentMostPicked.recentWinRate
  const placementDrop = recentMostPicked.recentAvgPlacement - recentMostPicked.avgPlacement

  if (
    recentMostPicked.recentPlays < 4
    || (
      selfDecline < 0.08
      && recentVsPlayerAvgGap < 0.12
      && winGap < 0.1
      && recentVsPlayerWinGap < 0.12
      && placementDrop < 0.25
    )
  ) return null

  const reasons = [
    `${formatPlayerName(recentMostPicked.name)} has been your most-played commander in the last ${recentGames} games (${recentMostPicked.recentPlays} picks).`,
    `Its recent average is ${formatAveragePoints(recentMostPicked.recentAvgFinalPoints)} versus its own long-term ${formatAveragePoints(recentMostPicked.avgFinalPoints)}.`,
    `Recent win rate is ${Math.round(recentMostPicked.recentWinRate * 100)}% versus ${Math.round(recentMostPicked.winRate * 100)}% overall.`,
  ]

  if (bestCommander && bestCommander.name !== recentMostPicked.name) {
    reasons.push(`${formatPlayerName(bestCommander.name)} has been stronger for you overall at ${formatAveragePoints(bestCommander.avgFinalPoints)} points per game.`)
  }

  return {
    score: selfDecline + winGap + Math.max(placementDrop, 0) + (recentMostPicked.recentPlays * 0.03),
    suggestion: {
      tone: 'rotation',
      title: `Turn focus away from ${formatPlayerName(recentMostPicked.name)}`,
      summary: `${formatPlayerName(recentMostPicked.name)} is slipping relative to its own earlier standard, and the recent reps are not paying off. Shifting away from it now is the clearest way to stop the slide.`,
      reasons,
    },
  }
}

function buildReturnToStrengthSuggestion(
  bestCommander: CommanderSnapshot | null,
  topPlayedCommander: CommanderSnapshot | null,
  recentMostPicked: CommanderSnapshot | null,
  overallAvg: number,
  uniqueCommanders: number,
  recentGames: number,
) {
  if (!bestCommander) return null
  if (bestCommander.recentPlays > 1) return null

  const advantage = bestCommander.avgFinalPoints - overallAvg
  const comparisonCommander = recentMostPicked ?? topPlayedCommander
  const focusGap = comparisonCommander && comparisonCommander.name !== bestCommander.name
    ? bestCommander.avgFinalPoints - comparisonCommander.avgFinalPoints
    : 0
  if (advantage < 0.15) return null
  if (uniqueCommanders < 3 && focusGap < 0.12) return null

  return {
    score: advantage + Math.max(focusGap, 0) + (uniqueCommanders * 0.03),
    suggestion: {
      tone: 'specialize',
      title: `Bring ${formatPlayerName(bestCommander.name)} back into the mix`,
      summary: `${formatPlayerName(bestCommander.name)} has been one of your strongest commanders, but it barely showed up in your last ${recentGames} games.`,
      reasons: [
        `${formatPlayerName(bestCommander.name)} averages ${formatAveragePoints(bestCommander.avgFinalPoints)} points per game versus your overall ${formatAveragePoints(overallAvg)}.`,
        comparisonCommander && comparisonCommander.name !== bestCommander.name
          ? `You are currently spending more reps on ${formatPlayerName(comparisonCommander.name)}, which has not been as efficient for you.`
          : `Your recent games are spread widely enough that a proven strength may be getting lost.`,
      ],
    },
  }
}

function buildExpandPoolSuggestion(
  topPlayedCommander: CommanderSnapshot | null,
  bestCommander: CommanderSnapshot | null,
  uniqueCommanders: number,
  overallAvg: number,
  totalGames: number,
) {
  if (!topPlayedCommander) return null

  const topShare = topPlayedCommander.plays / totalGames
  const isPlateauing = topPlayedCommander.avgFinalPoints <= overallAvg + 0.05
  const isWellPracticed = topPlayedCommander.plays >= 20

  if (topShare < 0.42 || !isPlateauing || !isWellPracticed) return null

  const reasons = [
    `${formatPlayerName(topPlayedCommander.name)} accounts for ${Math.round(topShare * 100)}% of your games across ${topPlayedCommander.plays} plays.`,
    `Its average output (${formatAveragePoints(topPlayedCommander.avgFinalPoints)}) is close to your overall baseline (${formatAveragePoints(overallAvg)}), so extra reps are not creating a big edge right now.`,
  ]

  if (bestCommander && bestCommander.name !== topPlayedCommander.name) {
    reasons.push(`${formatPlayerName(bestCommander.name)} has given you better returns, so mixing it back in could improve your results.`)
  } else {
    reasons.push(`A broader pool lifts your Commander Diversity factor without sacrificing much current output.`)
  }

  return {
    score: topShare + (Math.min(topPlayedCommander.plays, 60) * 0.002),
    suggestion: {
      tone: 'expand',
      title: 'Open your commander pool again',
      summary: `You are leaning hard on ${formatPlayerName(topPlayedCommander.name)}, but the results look more flat than dominant. Rotating a second option is likely worth it.`,
      reasons,
    },
  }
}

function buildCommanderSnapshots(
  orderedRecords: PlayerGameRecord[],
  recentRecords: PlayerGameRecord[],
): CommanderSnapshot[] {
  const recentByCommander = groupByCommander(recentRecords)
  const allByCommander = groupByCommander(orderedRecords)

  return [...allByCommander.entries()].map(([commanderName, records]) => {
    const wins = records.filter((record) => record.placement === 1).length
    const avgFinalPoints = round3(records.reduce((sum, record) => sum + record.finalPoints, 0) / records.length)
    const avgPlacement = round3(records.reduce((sum, record) => sum + record.placement, 0) / records.length)
    const recent = recentByCommander.get(commanderName) ?? []
    const recentWins = recent.filter((record) => record.placement === 1).length

    return {
      name: commanderName,
      plays: records.length,
      wins,
      winRate: toRate(wins, records.length),
      avgFinalPoints,
      avgPlacement,
      recentPlays: recent.length,
      recentWins,
      recentWinRate: toRate(recentWins, recent.length),
      recentAvgFinalPoints: recent.length > 0
        ? round3(recent.reduce((sum, record) => sum + record.finalPoints, 0) / recent.length)
        : avgFinalPoints,
      recentAvgPlacement: recent.length > 0
        ? round3(recent.reduce((sum, record) => sum + record.placement, 0) / recent.length)
        : avgPlacement,
    }
  })
}

type CommanderPickCandidate = PlayerCommanderPickSuggestion & { score: number }

function buildCommanderPickCandidate(
  commander: string,
  records: PlayerGameRecord[],
  orderedRecords: PlayerGameRecord[],
  overallAvg: number,
): CommanderPickCandidate | null {
  const plays = records.length
  if (plays === 0) return null

  const recentRecords = records.slice(-Math.min(5, records.length))
  const avgFinalPoints = round3(records.reduce((sum, record) => sum + record.finalPoints, 0) / plays)
  const recentAvg = round3(recentRecords.reduce((sum, record) => sum + record.finalPoints, 0) / recentRecords.length)
  const avgEdge = avgFinalPoints - overallAvg
  const recentEdge = recentAvg - overallAvg
  const gamesSinceLastPlayed = getGamesSinceLastPlayed(orderedRecords, commander)

  return [
    buildStabilityPickCandidate(commander, avgFinalPoints, recentAvg, avgEdge, recentEdge, plays),
    buildComebackPickCandidate(commander, gamesSinceLastPlayed, avgEdge, recentEdge, plays),
  ]
    .filter((entry): entry is CommanderPickCandidate => Boolean(entry))
    .sort((a, b) => b.score - a.score)[0] ?? null
}

function buildStabilityPickCandidate(
  commander: string,
  avgFinalPoints: number,
  recentAvg: number,
  avgEdge: number,
  recentEdge: number,
  plays: number,
): CommanderPickCandidate | null {
  if (plays < 3) return null
  if (avgEdge < 0.05 && recentEdge < 0.03) return null

  return {
    commander,
    focus: 'steady',
    title: 'Best bet for steady points',
    summary: `${commander} is one of this player’s safest scoring picks: ${formatAveragePoints(avgFinalPoints)} average overall and ${formatAveragePoints(recentAvg)} over the last few runs.`,
    score: avgEdge + Math.max(recentEdge, 0) + Math.min(plays, 8) * 0.015,
  }
}

function buildComebackPickCandidate(
  commander: string,
  gamesSinceLastPlayed: number,
  avgEdge: number,
  recentEdge: number,
  plays: number,
): CommanderPickCandidate | null {
  if (gamesSinceLastPlayed < 6 || plays < 3) return null
  if (avgEdge < 0.08 && recentEdge < 0.05) return null

  return {
    commander,
    focus: 'comeback',
    title: 'Strong commander worth revisiting',
    summary: `${commander} has drifted out of the rotation, but it still looks like one of the player’s cleaner point engines.`,
    score: 0.75 + avgEdge + Math.max(recentEdge, 0) + Math.min(gamesSinceLastPlayed, 10) * 0.03 + Math.min(plays, 8) * 0.01,
  }
}

function getGamesSinceLastPlayed(
  orderedRecords: PlayerGameRecord[],
  commander: string,
) {
  for (let index = orderedRecords.length - 1; index >= 0; index--) {
    if (orderedRecords[index]?.commander === commander) {
      return (orderedRecords.length - 1) - index
    }
  }

  return orderedRecords.length
}

function buildOrderedRecords(
  playerName: string,
  games: ProcessedGame[],
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
) {
  const orderedGames = [...games].sort(compareGamesChronological)
  const records = gameRecords[playerName] ?? {}

  return orderedGames
    .map((game) => records[game.gameId])
    .filter((record): record is PlayerGameRecord => Boolean(record))
}

function groupByCommander(records: PlayerGameRecord[]) {
  const grouped = new Map<string, PlayerGameRecord[]>()

  for (const record of records) {
    const bucket = grouped.get(record.commander)
    if (bucket) bucket.push(record)
    else grouped.set(record.commander, [record])
  }

  return grouped
}

function countCommanders(records: PlayerGameRecord[]) {
  const counts = new Map<string, number>()

  for (const record of records) {
    counts.set(record.commander, (counts.get(record.commander) ?? 0) + 1)
  }

  return counts
}

function toRate(value: number, total: number) {
  return total > 0 ? value / total : 0
}

function round3(value: number) {
  return Math.round(value * 1000) / 1000
}
