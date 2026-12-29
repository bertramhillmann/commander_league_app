import type { PlayerRatingRecord } from '~/composables/usePlayerRating'
import { calculateAverageCommanderMMRScore } from '~/composables/usePlayerRating'
import type { PlayerRatingConfig } from '~/utils/leagueSettings'

export interface AverageCommanderMmrTimelinePoint {
  gameId: string
  date: string
  commander: string
  rating: number
  /** Commander slots were still filled with the fallback MMR. */
  provisional: boolean
}

/** The player's average commander MMR after each of their games. `records` in chronological order. */
export function buildAverageCommanderMmrTimeline(
  records: PlayerRatingRecord[],
  dateByGameId: Map<string, string | Date>,
  config: PlayerRatingConfig,
  slotReduction: number,
  /** Commanders an admin lets count with fewer than the minimum games. */
  exceptedCommanders: readonly string[] = [],
): AverageCommanderMmrTimelinePoint[] {
  return records.map((record, index) => {
    const result = calculateAverageCommanderMMRScore(
      records.slice(0, index + 1),
      config.topCommandersForAverageMmr,
      config.minimumGamesForAverageCommanderMmr,
      config.missingCommanderMmr,
      config.usePeakCommanderMmrForAverage,
      slotReduction,
      0,
      exceptedCommanders,
    )
    return {
      gameId: record.gameId,
      date: formatGameDate(dateByGameId.get(record.gameId)),
      commander: record.commander,
      rating: result.averageCommanderMMR,
      provisional: result.fallbackSlots > 0,
    }
  })
}

function formatGameDate(date: string | Date | undefined) {
  if (!date) return ''
  return new Date(date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' })
}
