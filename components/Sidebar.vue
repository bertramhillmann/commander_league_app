<template>
  <Teleport to="body">
    <div v-if="modelValue" class="rating-sidebar">
      <div class="rating-sidebar__scrim" @click="close" />

      <aside class="rating-sidebar__panel">
        <div class="rating-sidebar__header">
          <div>
            <div class="rating-sidebar__eyebrow">{{ sidebarEyebrow }}</div>
            <h2 class="rating-sidebar__title">{{ displayName(playerName) }}</h2>
            <p class="rating-sidebar__meta">
              {{ sidebarMeta }}
            </p>
          </div>

          <button type="button" class="rating-sidebar__close" @click="close">
            Close
          </button>
        </div>

        <div v-if="mode === 'compare' && !comparisonDetail" class="rating-sidebar__state">
          No comparison data available for these players yet.
        </div>
        <div v-else-if="mode === 'compare'" class="rating-sidebar__content">
          <section class="rating-sidebar__overview">
            <div class="rating-sidebar__stats">
              <div class="rating-sidebar__stat">
                <span class="rating-sidebar__stat-value"><IconsPlayerRatingIcon :size="13" />{{ Math.round(comparisonDetail.target.rating) }}</span>
                <span class="rating-sidebar__stat-label">{{ displayName(comparisonDetail.target.playerName) }} Rating</span>
              </div>
              <div class="rating-sidebar__stat">
                <span class="rating-sidebar__stat-value"><IconsPlayerRatingIcon :size="13" />{{ Math.round(comparisonDetail.viewer.rating) }}</span>
                <span class="rating-sidebar__stat-label">{{ displayName(comparisonDetail.viewer.playerName) }} Rating</span>
              </div>
              <div class="rating-sidebar__stat">
                <span class="rating-sidebar__stat-value">{{ fmt(comparisonDetail.ratingGap) }}</span>
                <span class="rating-sidebar__stat-label">Rating Gap</span>
              </div>
              <div class="rating-sidebar__stat">
                <span class="rating-sidebar__stat-value">{{ comparisonDetail.leadingFactors.length }}</span>
                <span class="rating-sidebar__stat-label">Target Advantages</span>
              </div>
            </div>

            <div class="rating-sidebar__formula">
              <div class="rating-sidebar__formula-title">How to close the gap</div>
              <div class="rating-sidebar__formula-line">
                {{ comparisonDetail.summary }}
              </div>
              <div
                v-for="line in comparisonDetail.improvementIdeas"
                :key="line"
                class="rating-sidebar__formula-line"
              >
                {{ line }}
              </div>
            </div>

            <ChartsPerformanceTimeline
              :labels="comparisonHistoryLabels"
              :series="comparisonOverallSeries"
              title="Player Rating Comparison"
              subtitle="Both players' live rating across the shared league timeline."
              class="rating-sidebar__chart"
            />
          </section>

          <section class="rating-sidebar__factors">
            <article
              v-for="factor in comparisonFactorPanels"
              :key="factor.key"
              class="rating-sidebar__factor"
            >
              <div class="rating-sidebar__factor-top">
                <div>
                  <h3 class="rating-sidebar__factor-title">{{ factor.label }}</h3>
                  <p class="rating-sidebar__factor-description">{{ factor.note }}</p>
                </div>
                <div class="rating-sidebar__factor-stats">
                  <span class="rating-sidebar__factor-pill rating-sidebar__factor-pill--target">
                    {{ displayName(comparisonDetail.target.playerName) }} {{ fmt(factor.targetContribution) }}
                  </span>
                  <span class="rating-sidebar__factor-pill rating-sidebar__factor-pill--viewer">
                    {{ displayName(comparisonDetail.viewer.playerName) }} {{ fmt(factor.viewerContribution) }}
                  </span>
                  <span class="rating-sidebar__factor-pill rating-sidebar__factor-pill--accent">
                    Gap {{ factor.delta > 0 ? '+' : '' }}{{ fmt(factor.delta) }}
                  </span>
                </div>
              </div>

              <div class="rating-sidebar__factor-formula">{{ factor.tip }}</div>

              <ChartsPerformanceTimeline
                :labels="comparisonHistoryLabels"
                :series="factor.series"
                :title="factor.key === 'seasonPoints' ? 'Season Score Comparison' : `${factor.label} Comparison`"
                :subtitle="factor.key === 'seasonPoints'
                  ? 'Combined season score and each individual season over the shared league timeline.'
                  : 'Rating-point contribution across the shared league timeline.'"
                class="rating-sidebar__chart rating-sidebar__chart--factor"
              />
            </article>
          </section>
        </div>
        <div v-else-if="!detail" class="rating-sidebar__state">
          No Player Rating data available for this player yet.
        </div>
        <div v-else class="rating-sidebar__content">
          <section class="rating-sidebar__overview">
            <div class="rating-sidebar__stats">
              <div class="rating-sidebar__stat">
                <span class="rating-sidebar__stat-value"><IconsPlayerRatingIcon :size="13" />{{ Math.round(detail?.rating ?? 0) }}</span>
                <span class="rating-sidebar__stat-label">Current Rating</span>
              </div>
              <div class="rating-sidebar__stat">
                <span class="rating-sidebar__stat-value">{{ fmt(detail.weightedScore) }}</span>
                <span class="rating-sidebar__stat-label">Weighted Score</span>
              </div>
              <div class="rating-sidebar__stat">
                <span class="rating-sidebar__stat-value">{{ Math.round(detail.confidenceMultiplier * 100) }}%</span>
                <span class="rating-sidebar__stat-label">Confidence</span>
              </div>
              <div class="rating-sidebar__stat">
                <span class="rating-sidebar__stat-value">{{ detail.gamesPlayed }}</span>
                <span class="rating-sidebar__stat-label">Games Counted</span>
              </div>
            </div>

            <div class="rating-sidebar__formula">
              <div class="rating-sidebar__formula-title">How the final rating is formed</div>
              <div class="rating-sidebar__formula-line">
                1. Each factor becomes a normalized 0-100 score.
              </div>
              <div class="rating-sidebar__formula-line">
                2. That score is multiplied by its configured weight and averaged into a weighted score of
                <strong>{{ fmt(detail.weightedScore) }}</strong>.
              </div>
              <div class="rating-sidebar__formula-line">
                3. The weighted score is scaled by confidence:
                <strong>{{ fmt(detail.weightedScore) }}</strong>
                ×
                <strong>{{ fmt(detail.confidenceMultiplier) }}</strong>.
              </div>
              <div class="rating-sidebar__formula-line">
                4. The adjusted score is mapped into the rating band
                <strong>{{ detail.minRating }}</strong>
                -
                <strong>{{ detail.maxRating }}</strong>
                to produce
                <strong>{{ Math.round(detail.rating) }}</strong>.
              </div>
              <div v-if="detail.provisional" class="rating-sidebar__formula-note">
                Provisional until {{ detail.provisionalGames }} games are reached.
              </div>
            </div>

            <ChartsPerformanceTimeline
              :labels="historyLabels"
              :series="overallSeries"
              title="Player Rating Over Time"
              subtitle="The final rating across the shared league timeline."
              class="rating-sidebar__chart"
            />
          </section>

          <section class="rating-sidebar__factors">
            <article
              v-for="factor in factorPanels"
              :key="factor.key"
              class="rating-sidebar__factor"
            >
              <div class="rating-sidebar__factor-top">
                <div>
                  <h3 class="rating-sidebar__factor-title">{{ factor.current.label }}</h3>
                  <p class="rating-sidebar__factor-description">{{ factor.current.description }}</p>
                </div>
                <div class="rating-sidebar__factor-stats">
                  <span class="rating-sidebar__factor-pill">weight {{ Math.round(factor.current.weight * 100) }}%</span>
                  <span class="rating-sidebar__factor-pill rating-sidebar__factor-pill--accent">
                    +{{ fmt(factor.ratingContribution) }} rating
                  </span>
                </div>
              </div>

              <div class="rating-sidebar__factor-formula">{{ formatFactorExplanation(factor.current) }}</div>

              <ul class="rating-sidebar__factor-list">
                <li v-for="line in factor.current.detailLines" :key="line" :class="{ 'rating-sidebar__estimated-mmr': factor.key === 'averageCommanderMMR' && line.startsWith('average commander MMR:') && factor.current.detailLines.some((entry) => /^fallback slots used:\s*[1-9]/i.test(entry)) }">{{ line }}</li>
              </ul>

              <ChartsPerformanceTimeline
                :labels="historyLabels"
                :series="factor.series"
                :title="factor.key === 'seasonPoints' ? 'Season Scores Over Time' : `${factor.current.label} Over Time`"
                :subtitle="factor.key === 'seasonPoints'
                  ? 'Combined season score and each individual season over the league timeline.'
                  : 'Rating-point contribution across the shared league timeline.'"
                class="rating-sidebar__chart rating-sidebar__chart--factor"
              />
            </article>
          </section>
        </div>
      </aside>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { RATING_FACTOR_COLORS } from '~/utils/ratingFactorColors'
import type {
  PlayerRatingBreakdownKey,
  PlayerRatingDetail,
  PlayerRatingFactorDetail,
  PlayerRatingSnapshot,
} from '~/composables/usePlayerRating'
import { buildPlayerRatingDetail, formatPodDiff } from '~/composables/usePlayerRating'
import { useLeagueSettings } from '~/composables/useLeagueSettings'
import { formatAveragePoints, toDisplayPoints } from '~/utils/averagePoints'
import { buildAveragePlayerRatingSeries } from '~/utils/playerRatingTimeline'
import { buildLeagueSeasonRanges, hasActiveSeasons, playerSeasonScore } from '~/utils/leagueSettings'

const { displayName } = usePlayerNames()

const props = defineProps<{
  modelValue: boolean
  playerName: string
  comparePlayerName?: string
  mode?: 'rating' | 'compare'
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>()

const { players, gameRecords, games } = useLeagueState()
const { settings } = useLeagueSettings()
const mode = computed(() => props.mode ?? 'rating')
const sidebarEyebrow = computed(() => {
  if (mode.value === 'compare') return 'Player Matchup Analysis'
  return 'Player Rating Breakdown'
})
const sidebarMeta = computed(() => {
  if (mode.value === 'compare') return `Detailed Player Rating comparison against ${props.comparePlayerName ? displayName(props.comparePlayerName) : 'the selected player'}.`
  return 'Clickable factors use the same live data as the standings.'
})

const chronologicalGames = computed(() => [...games.value].sort(compareGamesChronological))
const playerState = computed(() => players.value[props.playerName] ?? null)
const comparePlayerState = computed(() =>
  props.comparePlayerName ? players.value[props.comparePlayerName] ?? null : null,
)

const detail = computed<PlayerRatingDetail | null>(() => {
  if (!playerState.value) return null

  return buildPlayerRatingDetail({
    player: playerState.value,
    players: players.value,
    gameRecords: gameRecords.value,
    games: chronologicalGames.value,
    settings: settings.value,
  })
})

const compareDetail = computed<PlayerRatingDetail | null>(() => {
  if (!comparePlayerState.value) return null

  return buildPlayerRatingDetail({
    player: comparePlayerState.value,
    players: players.value,
    gameRecords: gameRecords.value,
    games: chronologicalGames.value,
    settings: settings.value,
  })
})

const allPlayerRatingDetails = computed<PlayerRatingDetail[]>(() => {
  return Object.values(players.value)
    .filter((player) => player.gamesPlayed > 0)
    .map((player) => buildPlayerRatingDetail({
      player,
      players: players.value,
      gameRecords: gameRecords.value,
      games: chronologicalGames.value,
      settings: settings.value,
    }))
})

const leagueTimeline = computed(() =>
  chronologicalGames.value.map((game, index) => ({
    gameId: game.gameId,
    date: game.date,
    label: `${formatGameDate(game.date)} · L${index + 1}`,
  })),
)

const historyLabels = computed(() => leagueTimeline.value.map((entry) => entry.label))

const averagePlayerRatingSeries = computed(() =>
  buildAveragePlayerRatingSeries(
    allPlayerRatingDetails.value,
    leagueTimeline.value.map((entry) => entry.gameId),
  ),
)

const overallSeries = computed(() => {
  const series = [
    {
      name: 'Rating',
      color: '#f59e0b',
      data: buildAlignedRatingSeries(detail.value?.history ?? [], (entry) => entry.rating).data,
    },
  ]

  if (averagePlayerRatingSeries.value.some((value) => value !== null)) {
    series.push({
      name: 'League Avg',
      color: 'rgba(148, 163, 184, 0.3)',
      data: averagePlayerRatingSeries.value,
    })
  }

  return series
})

const factorKeyOrder: PlayerRatingBreakdownKey[] = [
  'recentPerformance',
  'allTimePerformance',
  'seasonPoints',
  'winRate',
  'commanderMMRContext',
  'averageCommanderMMR',
  'activityPoints',
  'clutch',
  'commanderDiversity',
]

function getFactorWeight(key: PlayerRatingBreakdownKey) {
  return key === 'activityPoints'
    ? settings.value.playerRating.weights.commanderPoints ?? 0
    : settings.value.playerRating.weights[key] ?? 0
}

const factorKeys = computed(() => factorKeyOrder.filter((key) => getFactorWeight(key) > 0))

const totalFactorWeight = computed(() =>
  Object.values(settings.value.playerRating.weights).reduce((sum, weight) => sum + weight, 0) || 1,
)

const factorColors = RATING_FACTOR_COLORS

const PLAYER_RATING_FACTOR_META: Record<PlayerRatingBreakdownKey, {
  label: string
  note: string
  tip: string
}> = {
  recentPerformance: {
    label: 'Recent Form',
    note: 'better finishes in recent games',
    tip: 'Improve recent form by turning your next few pods into podiums instead of trading middle placements.',
  },
  allTimePerformance: {
    label: 'Long-Term Performance',
    note: 'deeper full-history scoring base',
    tip: 'Build a longer stretch of above-average finishes so your long-term rating floor rises too.',
  },
  seasonPoints: {
    label: 'Season Points',
    note: 'average score across played league seasons',
    tip: 'Keep your average score strong in each season; seasons without games are not included.',
  },
  winRate: {
    label: 'Win Rate',
    note: 'more first places per game played',
    tip: 'Convert more top-table appearances into actual wins to close the cleanest rating gap.',
  },
  commanderMMRContext: {
    label: 'Pod Diff',
    note: 'beating the placements commander MMR predicts',
    tip: 'Every placement you finish above the one your commander MMR predicts adds 1 to your pod diff; every one below takes 1.',
  },
  averageCommanderMMR: {
    label: 'Average Commander MMR',
    note: 'bringing stronger commanders on average',
    tip: 'Raise this by succeeding with higher-MMR commanders instead of leaning only on lower-rated picks.',
  },
  activityPoints: {
    label: 'Activity',
    note: 'steady points volume and participation',
    tip: 'Show up consistently and keep banking real points so the activity component stays positive.',
  },
  clutch: {
    label: 'Finishes Against Stronger Players',
    note: 'outperforming stronger-rated players',
    tip: 'Finish above the placement expected from the player ratings in your pod.',
  },
  commanderDiversity: {
    label: 'Commander Diversity',
    note: 'maintaining results across more commanders',
    tip: 'Keep a broader set of commanders active so your rating is less dependent on one deck.',
  },
}

const COMPARISON_TARGET_COLOR = '#f59e0b'
const COMPARISON_VIEWER_COLOR = '#38bdf8'

function formatFactorExplanation(factor: PlayerRatingFactorDetail) {
  switch (factor.key) {
    case 'commanderMMRContext':
      return 'Starts at 0: every game adds the placements you finished above the one your commander MMR predicted against the pod, or takes those below it.'
    case 'averageCommanderMMR':
      return 'Shows the average strength of the commanders you bring into league games.'
    case 'activityPoints':
      return 'A small rating boost based on the real points you have earned by playing.'
    default:
      return factor.formula
  }
}

function formatRawFactorValue(
  key: PlayerRatingBreakdownKey,
  rawValue: number,
  detailLines: string[] = [],
) {
  const detailSummary = detailLines
    .filter((line) => !line.toLowerCase().startsWith('raw ='))
    .slice(0, key === 'winRate' ? 2 : 1)
    .join(', ')

  const base = (() => {
  switch (key) {
    case 'recentPerformance':
      return `raw score ${formatAveragePoints(rawValue)}`
    case 'allTimePerformance':
      return `adjusted avg ${formatAveragePoints(rawValue)}`
    case 'winRate':
      return `win rate ${Math.round(rawValue * 100)}%`
    case 'commanderMMRContext':
      return `pod diff ${formatPodDiff(rawValue)}`
    case 'averageCommanderMMR':
      return `avg commander MMR ${round3(rawValue)}`
    case 'activityPoints':
      return detailLines.find((line) => line.toLowerCase().startsWith('earned base points:'))
        ?.replace(/^earned base points:/i, 'total points:')
        .trim() ?? `total points ${round3(rawValue)}`
    case 'clutch':
      return `clutch value ${round3(rawValue)}`
    case 'commanderDiversity':
      return `diversity score ${round3(rawValue)}`
    default:
      return `${round3(rawValue)}`
  }
  })()

  return detailSummary ? `${base}; ${detailSummary}` : base
}

function buildAlignedRatingSeries(
  history: PlayerRatingSnapshot[],
  valueGetter: (entry: PlayerRatingSnapshot) => number,
  tooltipGetter?: (entry: PlayerRatingSnapshot) => string,
) {
  const historyByGameId = new Map(history.map((entry) => [entry.gameId, entry]))
  let hasStarted = false
  let lastValue: number | null = null
  let lastTooltip: string | null = null

  const data = leagueTimeline.value.map((timelineEntry) => {
    const snapshot = historyByGameId.get(timelineEntry.gameId)
    if (snapshot) {
      hasStarted = true
      lastValue = valueGetter(snapshot)
      lastTooltip = tooltipGetter ? tooltipGetter(snapshot) : null
      return lastValue
    }

    return hasStarted ? lastValue : null
  })

  if (!tooltipGetter) {
    return { data }
  }

  hasStarted = false
  lastTooltip = null

  const tooltipData = leagueTimeline.value.map((timelineEntry) => {
    const snapshot = historyByGameId.get(timelineEntry.gameId)
    if (snapshot) {
      hasStarted = true
      lastTooltip = tooltipGetter(snapshot)
      return lastTooltip
    }

    return hasStarted ? lastTooltip : null
  })

  return { data, tooltipData }
}

function toRatingContribution(
  factor: Pick<PlayerRatingFactorDetail, 'weightedContribution'>,
  confidenceMultiplier: number,
) {
  const ratingSpan = Math.max(0, settings.value.playerRating.maxRating - settings.value.playerRating.minRating)
  return round3(
    (factor.weightedContribution / totalFactorWeight.value)
    * confidenceMultiplier
    / 100
    * ratingSpan,
  )
}

function buildAverageFactorContributionSeries(key: PlayerRatingBreakdownKey): Array<number | null> {
  const historyMaps = allPlayerRatingDetails.value.map((playerDetail) =>
    new Map(playerDetail.history.map((entry) => [entry.gameId, entry])),
  )
  const lastContributions = new Array<number | null>(historyMaps.length).fill(null)
  const started = new Array<boolean>(historyMaps.length).fill(false)

  return leagueTimeline.value.map((timelineEntry) => {
    const activeContributions: number[] = []

    historyMaps.forEach((historyMap, index) => {
      const snapshot = historyMap.get(timelineEntry.gameId)
      if (snapshot) {
        started[index] = true
        lastContributions[index] = toRatingContribution(snapshot.factors[key], snapshot.confidenceMultiplier)
      }
      if (started[index] && lastContributions[index] !== null) {
        activeContributions.push(lastContributions[index])
      }
    })

    if (activeContributions.length === 0) return null
    return activeContributions.reduce((sum, contribution) => sum + contribution, 0) / activeContributions.length
  })
}

const SEASON_SCORE_COLORS = ['#38bdf8', '#a78bfa', '#f97316', '#f472b6', '#facc15', '#34d399']

function toDisplayScore(score: number | null) {
  return score === null ? null : toDisplayPoints(score)
}

function buildSeasonScoreSeries(playerName: string, totalColor: string) {
  if (!hasActiveSeasons(settings.value.seasons)) return []

  const seasons = buildLeagueSeasonRanges(settings.value.seasons)
  const recordsByGameId = gameRecords.value[playerName] ?? {}
  const scoresBySeason = seasons.map(() => [] as number[])
  const totalData: Array<number | null> = []
  const seasonData = seasons.map(() => [] as Array<number | null>)
  let firstGameMs: number | null = null

  for (const game of chronologicalGames.value) {
    const gameMs = new Date(game.date).getTime()
    const record = recordsByGameId[game.gameId]
    if (record && Number.isFinite(gameMs)) firstGameMs ??= gameMs
    const seasonIndex = record && Number.isFinite(gameMs)
      ? seasons.findIndex((season) => gameMs >= season.startMs && gameMs <= season.endMs)
      : -1
    if (seasonIndex >= 0 && record) scoresBySeason[seasonIndex].push(record.finalPoints)

    // As of this game: a season already over with too few games scores 0.
    const seasonScores = scoresBySeason
      .map((scores, index) => {
        const isWithinSeason = Number.isFinite(gameMs)
          && gameMs >= seasons[index].startMs
          && gameMs <= seasons[index].endMs
        const score = Number.isFinite(gameMs)
          ? playerSeasonScore(scores, seasons[index], gameMs, firstGameMs)
          : null
        seasonData[index].push(isWithinSeason ? score : null)
        return score
      })
      .filter((score): score is number => score !== null)
    totalData.push(seasonScores.length > 0
      ? seasonScores.reduce((sum, score) => sum + score, 0) / seasonScores.length
      : null)
  }

  return [
    { name: 'Season Score', color: totalColor, data: totalData.map(toDisplayScore) },
    ...seasons.map((season, index) => ({
      name: season.label,
      color: SEASON_SCORE_COLORS[index % SEASON_SCORE_COLORS.length],
      data: seasonData[index].map(toDisplayScore),
    })),
  ]
}

function buildAverageSeasonScoreSeries(): Array<number | null> {
  const playerTotalSeries = Object.keys(players.value)
    .map((playerName) => buildSeasonScoreSeries(playerName, '')[0]?.data ?? [])

  return leagueTimeline.value.map((_entry, index) => {
    const scores = playerTotalSeries
      .map((series) => series[index])
      .filter((score): score is number => typeof score === 'number')
    return scores.length > 0 ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null
  })
}

const comparisonDetail = computed(() => {
  if (!detail.value || !compareDetail.value) return null

  const factorEntries = factorKeys.value
    .map((key) => {
      const targetCurrent = detail.value?.current?.factors[key]
      const viewerCurrent = compareDetail.value?.current?.factors[key]
      if (!targetCurrent || !viewerCurrent) return null

      return {
        key,
        label: PLAYER_RATING_FACTOR_META[key].label,
        note: PLAYER_RATING_FACTOR_META[key].note,
        tip: PLAYER_RATING_FACTOR_META[key].tip,
        delta: round3(
          toRatingContribution(targetCurrent, detail.value.current?.confidenceMultiplier ?? 0)
          - toRatingContribution(viewerCurrent, compareDetail.value.current?.confidenceMultiplier ?? 0),
        ),
        targetContribution: toRatingContribution(targetCurrent, detail.value.current?.confidenceMultiplier ?? 0),
        viewerContribution: toRatingContribution(viewerCurrent, compareDetail.value.current?.confidenceMultiplier ?? 0),
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((left, right) => Math.abs(right.delta) - Math.abs(left.delta))

  const leadingFactors = factorEntries.filter((entry) => entry.delta > 0.01)
  const viewerAdvantages = factorEntries.filter((entry) => entry.delta < -0.01)
  const topLabels = leadingFactors.slice(0, 3).map((entry) => entry.label)

  return {
    target: detail.value,
    viewer: compareDetail.value,
    ratingGap: round3(detail.value.rating - compareDetail.value.rating),
    leadingFactors,
    viewerAdvantages,
    summary: topLabels.length > 0
      ? `${displayName(detail.value.playerName)} currently pulls ahead through ${joinNaturalLanguage(topLabels)}.`
      : `${displayName(compareDetail.value.playerName)} already matches or exceeds ${displayName(detail.value.playerName)} across the main rating factors.`,
    improvementIdeas: leadingFactors.slice(0, 4).map((entry) => PLAYER_RATING_FACTOR_META[entry.key].tip),
  }
})

const comparisonHistoryLabels = computed(() => leagueTimeline.value.map((entry) => entry.label))

const comparisonOverallSeries = computed(() => {
  if (!comparisonDetail.value) return []

  const targetSeries = buildAlignedRatingSeries(
    comparisonDetail.value.target.history,
    (entry) => entry.rating,
  )
  const viewerSeries = buildAlignedRatingSeries(
    comparisonDetail.value.viewer.history,
    (entry) => entry.rating,
  )

  return [
    {
      name: comparisonDetail.value.target.playerName,
      color: COMPARISON_TARGET_COLOR,
      data: targetSeries.data,
    },
    {
      name: comparisonDetail.value.viewer.playerName,
      color: COMPARISON_VIEWER_COLOR,
      data: viewerSeries.data,
    },
  ]
})

const comparisonFactorPanels = computed(() => {
  if (!comparisonDetail.value) return []

  return factorKeys.value
    .map((key) => {
      const targetCurrent = comparisonDetail.value?.target.current?.factors[key]
      const viewerCurrent = comparisonDetail.value?.viewer.current?.factors[key]
      if (!targetCurrent || !viewerCurrent) return null
      const targetContribution = toRatingContribution(
        targetCurrent,
        comparisonDetail.value.target.current?.confidenceMultiplier ?? 0,
      )
      const viewerContribution = toRatingContribution(
        viewerCurrent,
        comparisonDetail.value.viewer.current?.confidenceMultiplier ?? 0,
      )

      return {
        key,
        label: PLAYER_RATING_FACTOR_META[key].label,
        note: PLAYER_RATING_FACTOR_META[key].note,
        tip: PLAYER_RATING_FACTOR_META[key].tip,
        delta: round3(targetContribution - viewerContribution),
        targetContribution,
        viewerContribution,
        totalContribution: targetContribution + viewerContribution,
        series: key === 'seasonPoints'
          ? [
              ...buildSeasonScoreSeries(comparisonDetail.value.target.playerName, COMPARISON_TARGET_COLOR)
                .map((series) => ({ ...series, name: `${displayName(comparisonDetail.value.target.playerName)} · ${series.name}` })),
              ...buildSeasonScoreSeries(comparisonDetail.value.viewer.playerName, COMPARISON_VIEWER_COLOR)
                .map((series) => ({ ...series, name: `${displayName(comparisonDetail.value.viewer.playerName)} · ${series.name}` })),
              {
                name: 'League Avg',
                color: 'rgba(148, 163, 184, 0.3)',
                data: buildAverageSeasonScoreSeries(),
              },
            ]
          : [
              {
                name: comparisonDetail.value.target.playerName,
                color: COMPARISON_TARGET_COLOR,
                ...buildAlignedRatingSeries(
                  comparisonDetail.value.target.history,
                  (entry) => toRatingContribution(entry.factors[key], entry.confidenceMultiplier),
                  (entry) => formatRawFactorValue(key, entry.factors[key].rawValue, entry.factors[key].detailLines),
                ),
              },
              {
                name: comparisonDetail.value.viewer.playerName,
                color: COMPARISON_VIEWER_COLOR,
                ...buildAlignedRatingSeries(
                  comparisonDetail.value.viewer.history,
                  (entry) => toRatingContribution(entry.factors[key], entry.confidenceMultiplier),
                  (entry) => formatRawFactorValue(key, entry.factors[key].rawValue, entry.factors[key].detailLines),
                ),
              },
            ],
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((left, right) => right.totalContribution - left.totalContribution)
})

const factorPanels = computed(() =>
  factorKeys.value
    .map((key) => {
      const current = detail.value?.current?.factors[key]
      if (!current) return null

      return {
        key,
        current,
        ratingContribution: toRatingContribution(current, detail.value?.current?.confidenceMultiplier ?? 0),
        series: key === 'seasonPoints'
          ? [
              ...buildSeasonScoreSeries(props.playerName, factorColors[key]),
              {
                name: 'League Avg',
                color: 'rgba(148, 163, 184, 0.3)',
                data: buildAverageSeasonScoreSeries(),
              },
            ]
          : [
              {
                name: 'Contribution',
                color: factorColors[key],
                ...buildAlignedRatingSeries(
                  detail.value?.history ?? [],
                  (entry) => toRatingContribution(entry.factors[key], entry.confidenceMultiplier),
                  (entry) => formatRawFactorValue(key, entry.factors[key].rawValue, entry.factors[key].detailLines),
                ),
              },
              {
                name: 'League Avg',
                color: 'rgba(148, 163, 184, 0.3)',
                data: buildAverageFactorContributionSeries(key),
              },
            ],
      }
    })
    .filter((entry): entry is {
      key: PlayerRatingBreakdownKey
      current: PlayerRatingFactorDetail
      series: {
        name: string
        color: string
        data: Array<number | null>
        tooltipData?: Array<string | null>
      }[]
    } => Boolean(entry))
    .sort((left, right) => right.ratingContribution - left.ratingContribution),
)

useScrollLock(() => props.modelValue)

onMounted(() => {
  if (!import.meta.client) return
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  if (!import.meta.client) return
  window.removeEventListener('keydown', onKeyDown)
})

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.modelValue) {
    close()
  }
}

function close() {
  emit('update:modelValue', false)
}

function round3(value: number) {
  return Math.round(value * 1000) / 1000
}

function joinNaturalLanguage(items: string[]) {
  if (items.length === 0) return ''
  if (items.length === 1) return items[0]
  if (items.length === 2) return `${items[0]} and ${items[1]}`
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`
}

function compareGamesChronological(
  a: { date: string | Date, gameId: string },
  b: { date: string | Date, gameId: string },
) {
  const diff = new Date(a.date).getTime() - new Date(b.date).getTime()
  if (diff !== 0) return diff
  return a.gameId.localeCompare(b.gameId)
}

function fmt(value: number) {
  if (!Number.isFinite(value)) return '0'
  return value % 1 === 0 ? String(value) : value.toFixed(2).replace(/\.?0+$/, '')
}

function formatGameDate(value: string | Date | undefined) {
  if (!value) return 'Unknown date'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown date'
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

</script>

<style scoped lang="scss">
.rating-sidebar {
  position: fixed;
  inset: 0;
  z-index: 1200;
}

.rating-sidebar__scrim {
  position: absolute;
  inset: 0;
  background: rgba(7, 6, 5, 0.7);
  backdrop-filter: blur(3px);
}

.rating-sidebar__panel {
  position: absolute;
  top: 0;
  right: 0;
  width: min(760px, 100%);
  height: 100%;
  background:
    linear-gradient(180deg, rgba(15, 14, 12, 0.98), rgba(13, 11, 10, 0.98)),
    rgba(13, 11, 10, 0.98);
  border-left: 1px solid rgba($border-color, 0.85);
  box-shadow: -22px 0 50px rgba(0, 0, 0, 0.38);
  overflow-y: auto;
}

.rating-sidebar__header {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: $spacing-4;
  padding: $spacing-4;
  background: rgba(13, 11, 10, 0.94);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid rgba($border-color, 0.8);

  &::after {
    content: '';
    position: absolute;
    bottom: -1px;
    left: 0;
    right: 0;
    height: 1px;
    background: linear-gradient(90deg, transparent, rgba($color-primary-light, 0.35), transparent);
  }
}

.rating-sidebar__eyebrow {
  font-size: 11px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgba($color-primary-light, 0.8);
}

.rating-sidebar__title {
  margin: 6px 0 4px;
  font-size: clamp(1.7rem, 2.4vw, 2.2rem);
  color: $color-text;
  letter-spacing: -0.01em;
}

.rating-sidebar__meta {
  margin: 0;
  color: $color-text-muted;
  font-size: 0.95rem;
}

.rating-sidebar__close {
  border: 1px solid rgba($border-color, 0.8);
  background: rgba($color-bg-elevated, 0.75);
  color: $color-text-muted;
  border-radius: $border-radius-full;
  padding: 0.55rem 0.9rem;
  cursor: pointer;
  font-size: 0.85rem;
  letter-spacing: 0.04em;
  transition: background 150ms ease, color 150ms ease, border-color 150ms ease;

  &:hover {
    background: rgba($color-bg-elevated, 1);
    color: $color-text;
    border-color: rgba($border-color, 1);
  }
}

.rating-sidebar__content {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  padding: $spacing-4;
}

.rating-sidebar__overview,
.rating-sidebar__factor {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  padding: $spacing-4;
  background: rgba(0, 0, 0, 0.25);
  border-radius: 0;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
}

.rating-sidebar__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: $spacing-3;
}

.rating-sidebar__stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: $spacing-3;
  border-radius: $border-radius-lg;
  background: rgba(255, 255, 255, 0.03);
  border-top: 2px solid rgba($color-primary-light, 0.3);
}

.rating-sidebar__stat-value {
  font-size: 1.4rem;
  font-weight: $font-weight-bold;
  color: $color-text;
  line-height: 1.1;
}

.rating-sidebar__stat-label {
  color: $color-text-muted;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.07em;
}

.rating-sidebar__formula {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rating-sidebar__formula-title,
.rating-sidebar__factor-title {
  margin: 0;
  color: $color-text;
  font-size: 1rem;
  font-weight: $font-weight-semibold;
  letter-spacing: -0.01em;
}

.rating-sidebar__formula-line,
.rating-sidebar__formula-note,
.rating-sidebar__factor-description,
.rating-sidebar__factor-formula {
  color: $color-text-muted;
  line-height: 1.55;
}

.rating-sidebar__formula-note {
  color: #fbbf24;
}

.rating-sidebar__chart {
  min-height: 260px;
}

.rating-sidebar__chart--factor {
  min-height: 220px;
}

.rating-sidebar__factors {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
}

.rating-sidebar__factor-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: $spacing-4;
}

.rating-sidebar__factor-stats {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.rating-sidebar__factor-pill {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: $border-radius-md;
  background: rgba(255, 255, 255, 0.04);
  color: $color-text-muted;
  font-size: 0.8rem;
  letter-spacing: 0.02em;
}

.rating-sidebar__factor-pill--accent {
  border-color: rgba($color-primary-light, 0.45);
  color: $color-primary-light;
}

.rating-sidebar__factor-pill--target {
  border-color: rgba(#f59e0b, 0.4);
  color: #fcd34d;
}

.rating-sidebar__factor-pill--viewer {
  border-color: rgba(#38bdf8, 0.4);
  color: #7dd3fc;
}

.rating-sidebar__factor-list {
  margin: 0;
  padding-left: 1.2rem;
  color: $color-text-muted;
  display: grid;
  gap: 6px;
}

.rating-sidebar__estimated-mmr {
  color: $color-alert;
}

.rating-sidebar__state {
  padding: $spacing-4;
  color: $color-text-muted;
}

@media (max-width: 860px) {
  .rating-sidebar__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .rating-sidebar__factor-top {
    flex-direction: column;
  }

  .rating-sidebar__factor-stats {
    justify-content: flex-start;
  }
}
</style>
