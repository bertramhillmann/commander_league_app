import { compareGamesChronological } from '~/composables/useLeagueState'
import { calculateAverageCommanderMMRScore, calculateCommanderSlotReduction } from '~/composables/usePlayerRating'
import { getCommanderTierFromMMR, type CommanderMMRTier } from '~/composables/useCommanderMMR'

export type TopCommander = { commander: string, mmr: number, tier: CommanderMMRTier }
export type AverageCommanderMmr = { value: number, estimated: boolean }
export type PlayerCommanderStats = { topCommander: TopCommander | null, averageMmr: AverageCommanderMmr }

/** Per player, by league name: the top commander by current MMR and the average commander MMR of the player rating. */
export function usePlayerCommanderStats() {
  const { standings, gameRecords, games } = useLeagueState()
  const { settings } = useLeagueSettings()

  const chronologicalGames = computed(() => [...games.value].sort(compareGamesChronological))

  function topCommanderByMmr(playerName: string): TopCommander | null {
    const latest = new Map<string, number>()
    for (const record of Object.values(gameRecords.value[playerName] ?? {})) {
      latest.set(record.commander, record.commanderMMRAfter)
    }
    const [best] = [...latest.entries()]
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    return best ? { commander: best[0], mmr: best[1], tier: getCommanderTierFromMMR(best[1]) } : null
  }

  function averageCommanderMmr(playerName: string): AverageCommanderMmr {
    const records = Object.values(gameRecords.value[playerName] ?? {})
    const rating = settings.value.playerRating
    const result = calculateAverageCommanderMMRScore(
      records,
      rating.topCommandersForAverageMmr,
      rating.minimumGamesForAverageCommanderMmr,
      rating.missingCommanderMmr,
      rating.usePeakCommanderMmrForAverage,
      calculateCommanderSlotReduction(records, chronologicalGames.value, settings.value),
    )
    return { value: result.averageCommanderMMR, estimated: result.fallbackSlots > 0 }
  }

  return computed(() => new Map<string, PlayerCommanderStats>(standings.value.map(player => [player.name, {
    topCommander: topCommanderByMmr(player.name),
    averageMmr: averageCommanderMmr(player.name),
  }])))
}
