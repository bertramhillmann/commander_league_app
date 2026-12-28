<template>
  <div class="league-chart" :class="{ 'league-chart--compact': compact }">
    <div class="league-chart__header">
      <span class="league-chart__title">{{ title }}</span>
      <span class="league-chart__summary">{{ points.length }} games</span>
    </div>

    <div v-if="points.length > 0" class="league-chart__frame">
      <canvas ref="canvasRef" class="league-chart__canvas" @click="onCanvasClick" />
    </div>

    <div v-else class="league-chart__empty">
      No league history yet.
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Chart, ChartConfiguration, Plugin, TooltipItem } from 'chart.js'
import type { LeagueRankTimelinePoint } from '~/utils/playerLeagueTimeline'

const props = withDefaults(defineProps<{
  points: LeagueRankTimelinePoint[]
  title?: string
  compact?: boolean
}>(), {
  title: 'League Placement Over Time',
  compact: false,
})

const emit = defineEmits<{
  pointClick: [gameId: string]
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
let chart: Chart | null = null

function onCanvasClick(event: MouseEvent) {
  if (!chart || !canvasRef.value || props.points.length === 0) return
  const rect = canvasRef.value.getBoundingClientRect()
  const pixelX = event.clientX - rect.left
  const rawIndex = chart.scales.x.getValueForPixel(pixelX)
  if (rawIndex === undefined) return
  const index = Math.max(0, Math.min(props.points.length - 1, Math.round(rawIndex)))
  const gameId = props.points[index]?.gameId
  if (gameId) emit('pointClick', gameId)
}

const maxRank = computed(() =>
  Math.max(...props.points.map((point) => point.totalPlayers), 4),
)

watch(
  () => props.points,
  async () => {
    await renderChart()
  },
  { deep: true },
)

onMounted(async () => {
  await renderChart()
})

onBeforeUnmount(() => {
  if (chart) chart.destroy()
})

async function renderChart() {
  if (!canvasRef.value || !import.meta.client) return

  const { default: ChartJS } = await import('chart.js/auto')
  if (chart) chart.destroy()
  chart = new ChartJS(canvasRef.value, buildConfig())
}

function buildConfig(): ChartConfiguration<'line' | 'scatter'> {
  const labels = props.points.map((point) => point.dateLabel)
  const ranks = props.points.map((point) => point.rank)
  const missedGames = props.points.map((point, index) =>
    point.participated ? { x: index, y: null } : { x: index, y: point.rank },
  )

  return {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          type: 'line',
          label: 'League Rank',
          data: ranks,
          borderColor: '#2c9c6a',
          backgroundColor: 'rgba(44, 156, 106, 0.12)',
          tension: 0.24,
          borderWidth: props.compact ? 1.6 : 1.9,
          pointRadius: props.points.map((point) => pointRadius(point)),
          pointHoverRadius: props.compact ? 3 : 4,
          pointBackgroundColor: props.points.map((point) => pointColor(point)),
          pointBorderColor: '#13110f',
          pointBorderWidth: 0.9,
          fill: false,
        },
        {
          type: 'scatter',
          label: 'Missed Game',
          data: missedGames,
          pointRadius: 0,
          pointHoverRadius: 0,
          pointBackgroundColor: 'rgba(0, 0, 0, 0)',
          pointBorderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: {
        padding: {
          top: 8,
          right: 6,
          bottom: 2,
          left: 2,
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          displayColors: false,
          backgroundColor: 'rgba(18, 16, 14, 0.96)',
          borderColor: 'rgba(44, 156, 106, 0.24)',
          borderWidth: 1,
          titleColor: '#f1ebe0',
          bodyColor: '#cfc5b4',
          padding: 10,
          callbacks: {
            title(items) {
              const item = items[0]
              const point = props.points[item.dataIndex]
              return point?.dateLabel ?? item.label
            },
            label(item: TooltipItem<'line' | 'scatter'>) {
              const point = props.points[item.dataIndex]
              if (!point) return ''
              const rank = [`Rank ${point.rank} of ${point.totalPlayers}`, `${fmt(point.totalScore)} score`].join(' • ')
              const result = point.placement === null
                ? 'Did not participate'
                : [`Finished ${point.placement} of ${point.playerCount}`, point.commander].filter(Boolean).join(' • ')
              return [rank, result]
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            color: 'rgba(142, 135, 124, 0.72)',
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 5,
            font: { size: 9 },
          },
        },
        y: {
          reverse: true,
          min: 0.5,
          max: maxRank.value + 0.5,
          ticks: {
            autoSkip: false,
            color: 'rgba(142, 135, 124, 0.78)',
            callback(value) {
              const numericValue = Number(value)
              if (!Number.isInteger(numericValue)) return ''
              return `${numericValue}`
            },
            font: { size: 9 },
            padding: 6,
          },
          grid: {
            color: 'rgba(142, 135, 124, 0.1)',
            drawTicks: false,
          },
          border: { display: false, dash: [2, 3] },
        },
      },
    },
    plugins: [missedGamePlugin],
  }
}

function isLastPlace(point: LeagueRankTimelinePoint) {
  return point.placement !== null && point.placement === point.playerCount
}

// Dots show the game's result: first place yellow, last place red, missed games gray.
function pointColor(point: LeagueRankTimelinePoint) {
  if (point.placement === null) return '#8e877c'
  if (point.placement === 1) return '#f5c93b'
  if (isLastPlace(point)) return '#e5404a'
  return '#2c9c6a'
}

function pointRadius(point: LeagueRankTimelinePoint) {
  const highlighted = point.placement === 1 || isLastPlace(point)
  if (props.compact) return highlighted ? 2.2 : 1.5
  return highlighted ? 3.2 : 2.1
}

const missedGamePlugin: Plugin<'line' | 'scatter'> = {
  id: 'missed-game-labels',
  afterDatasetsDraw(chartInstance) {
    const datasetMeta = chartInstance.getDatasetMeta(1)
    if (!datasetMeta) return

    const { ctx } = chartInstance
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '700 9px sans-serif'

    datasetMeta.data.forEach((element, index) => {
      const point = props.points[index]
      if (point?.participated) return
      ctx.fillStyle = 'rgba(142, 135, 124, 0.88)'
      ctx.fillText('x', element.x, element.y - 9)
    })

    ctx.restore()
  },
}

function fmt(n: number) {
  if (n === 0) return '0'
  return n % 1 === 0 ? String(n) : n.toFixed(3).replace(/\.?0+$/, '')
}
</script>

<style lang="scss" scoped>
.league-chart {
  background: rgba($color-bg-elevated, 0.45);
  border-radius: $border-radius-lg;
  padding: $spacing-2 $spacing-3;
  display: flex;
  flex-direction: column;
  gap: $spacing-1;
  flex: 1 1 auto;
  min-height: 0;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-2;
  }

  &__title {
    font-size: $font-size-xs;
    font-weight: $font-weight-semibold;
    color: $color-text;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  &__summary {
    font-size: 10px;
    color: $color-text-muted;
  }

  &__frame {
    min-height: 106px;
    flex: 1 1 auto;
    position: relative;
    overflow: hidden;
  }

  &__canvas {
    display: block;
    width: 100%;
    height: 100%;
    cursor: pointer;
  }

  &__empty {
    font-size: $font-size-xs;
    color: $color-text-muted;
  }
}
</style>
