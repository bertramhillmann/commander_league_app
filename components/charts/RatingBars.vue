<template>
  <section class="rating-bars" :aria-label="`${label}: player rating by factor`">
    <ul v-if="legend.length" class="rating-bars__legend">
      <li v-for="entry in legend" :key="entry.key" class="rating-bars__legend-item">
        <span class="rating-bars__swatch" :style="{ backgroundColor: entry.color }" aria-hidden="true" />
        {{ entry.label }}
      </li>
    </ul>

    <UITableScroll :label="`${label} chart`">
      <p v-if="!bars.length" class="rating-bars__empty">No players yet.</p>
      <div v-else class="rating-bars__chart" :style="{ '--plot-height': `${PLOT_HEIGHT}px`, '--columns': bars.length }">
        <div class="rating-bars__axis" aria-hidden="true">
          <div class="rating-bars__plot">
            <span v-for="tick in scale.ticks" :key="tick" class="rating-bars__tick" :style="{ bottom: `${toPx(tick)}px` }">{{ tick }}</span>
          </div>
        </div>

        <div class="rating-bars__body">
          <div class="rating-bars__grid" aria-hidden="true">
            <span
              v-for="tick in scale.ticks"
              :key="tick"
              class="rating-bars__gridline"
              :class="{ 'rating-bars__gridline--base': tick === 0 }"
              :style="{ bottom: `${toPx(tick)}px` }"
            />
          </div>

          <ol class="rating-bars__columns">
            <li
              v-for="bar in bars"
              :key="bar.row.name"
              class="rating-bars__column"
              :class="{ 'rating-bars__column--self': bar.row.name === selfName }"
            >
              <button
                type="button"
                class="rating-bars__plot rating-bars__hit"
                :aria-label="bar.description"
                @click="emit('select', bar.row)"
                @mouseenter="emit('enter', bar.row, $event)"
                @mousemove="emit('move', $event)"
                @mouseleave="emit('leave')"
                @focus="onFocus(bar.row, $event)"
                @blur="emit('leave')"
              >
                <span class="rating-bars__total">{{ Math.round(bar.row.totalScore) }}</span>
                <span class="rating-bars__stack">
                  <span
                    v-for="segment in bar.segments"
                    :key="segment.key"
                    class="rating-bars__segment"
                    :class="{ 'rating-bars__segment--gap': segment.gap }"
                    :style="{ height: `${segment.height}px`, backgroundColor: segment.color, color: segment.ink }"
                  ><template v-if="segment.height >= MIN_LABEL_HEIGHT">{{ Math.round(segment.value) }}</template></span>
                </span>
              </button>

              <NuxtLink class="rating-bars__player" :to="`/players/${encodeURIComponent(bar.row.name)}`">
                <PlayersPlayerPortrait :name="bar.row.name" :size="34" :tone="rankTone(bar.row.rank)" />
                <span class="rating-bars__name" :title="displayName(bar.row.name)">{{ displayName(bar.row.name) }}</span>
                <span class="rating-bars__rank">#{{ bar.row.rank }}</span>
              </NuxtLink>
            </li>
          </ol>
        </div>
      </div>
    </UITableScroll>
  </section>
</template>

<script setup lang="ts" generic="Row extends RatingBarsRow">
// The standings as stacked bars: one column per player, one segment per factor of the
// Player Rating, so the column's height is the rating the league is ranked by.
import type { PlayerRatingConfig } from '~/utils/leagueSettings'
import { ratingFactorPoints, type RatingBreakdown } from '~/utils/ratingFactorPoints'

type RatingBarsRow = {
  name: string
  rank: number
  totalScore: number
  ratingBreakdown?: RatingBreakdown | null
}

const props = defineProps<{
  /** What the chart shows, e.g. "Standings". */
  label: string
  /** In the order of the columns. */
  rows: Row[]
  rating: PlayerRatingConfig
  /** The player whose column is highlighted. */
  selfName?: string
}>()

const emit = defineEmits<{
  select: [row: Row]
  enter: [row: Row, at: { clientX: number, clientY: number }]
  move: [event: MouseEvent]
  leave: []
}>()

const { displayName } = usePlayerNames()

const PLOT_HEIGHT = 380
const MIN_LABEL_HEIGHT = 15
const BASE_COLOR = '#5b554c'

const scale = computed(() => {
  const highest = Math.max(0, ...props.rows.map(row => row.totalScore)) || 1000
  const magnitude = 10 ** Math.floor(Math.log10(highest / 5))
  const step = [1, 2, 5, 10].map(factor => factor * magnitude).find(size => highest / size <= 5) ?? 10 * magnitude
  const count = Math.ceil(highest / step)
  return { max: count * step, ticks: Array.from({ length: count + 1 }, (_, index) => index * step) }
})

function toPx(value: number) {
  return (value / scale.value.max) * PLOT_HEIGHT
}

/** Every value that goes into a rating, from the bottom of the column up. */
function valuesOf(row: Row) {
  const factors = ratingFactorPoints(row.ratingBreakdown, props.rating)
  // With a minimum rating above 0, everyone starts from it.
  return factors.length && props.rating.minRating > 0
    ? [{ key: 'base', label: 'Base rating', color: BASE_COLOR, value: props.rating.minRating, maxValue: props.rating.minRating }, ...factors]
    : factors
}

const bars = computed(() => props.rows.map((row) => {
  const values = valuesOf(row)
  const shown = values.filter(entry => entry.value > 0)
  return {
    row,
    segments: shown.map((entry, index) => {
      const height = toPx(entry.value)
      return {
        key: entry.key,
        color: entry.color,
        value: entry.value,
        ink: inkOn(entry.color),
        height,
        // Dark gap to the segment above; a sliver would vanish in it.
        gap: index < shown.length - 1 && height > 4,
      }
    }),
    description: [
      `#${row.rank} ${displayName(row.name)}, rating ${Math.round(row.totalScore)}`,
      ...values.map(entry => `${entry.label} ${Math.round(entry.value)} of ${Math.round(entry.maxValue)}`),
    ].join('; '),
  }
}))

const legend = computed(() => {
  const rated = props.rows.find(row => row.ratingBreakdown)
  return rated ? valuesOf(rated) : []
})

/** Dark or light figures, whichever stands out more on the segment. */
function inkOn(hex: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.18 ? '#0b0a09' : '#ffffff'
}

function rankTone(rank: number) {
  return rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'default'
}

/** Keyboard focus shows the same hover, beside the top of the column. */
function onFocus(row: Row, event: FocusEvent) {
  const target = event.currentTarget as HTMLElement
  if (!target.matches(':focus-visible')) return
  const box = target.getBoundingClientRect()
  emit('enter', row, { clientX: box.right, clientY: box.top })
}
</script>

<style lang="scss" scoped>
$axis-width: 3.25rem;
$column-width: 4.75rem; // the narrowest a column gets before the chart scrolls
$bar-width: 2.75rem;
$plot-headroom: 2rem; // for the rating above the highest bar

.rating-bars {
  &__legend {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-2 $spacing-4;
    margin: 0;
    padding: $spacing-3 $spacing-4;
    list-style: none;
    background: $color-bg-card;
    border-bottom: 1px solid rgba($border-color, 0.7);
  }

  &__legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: $font-size-xs;
    color: $color-text-muted;
  }

  &__swatch {
    width: 10px;
    height: 10px;
  }

  &__empty {
    margin: 0;
    padding: $spacing-6 $spacing-4;
    color: $color-text-muted;
    text-align: center;
  }

  &__chart {
    display: flex;
    // Wider than the viewport once the columns would get too narrow: then it scrolls.
    width: max(100%, calc(#{$axis-width} + var(--columns) * #{$column-width}));
  }

  &__axis {
    @include table-sticky-cell;
    flex: 0 0 $axis-width;
  }

  &__plot {
    position: relative;
    height: calc(var(--plot-height) + #{$plot-headroom});
  }

  &__tick {
    position: absolute;
    right: $spacing-2;
    transform: translateY(50%);
    font-size: 11px;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: $color-text-muted;
  }

  &__body {
    position: relative;
    flex: 1 1 0;
    min-width: 0;
  }

  &__grid {
    position: absolute;
    inset: $plot-headroom 0 auto;
    height: var(--plot-height);
    pointer-events: none;
  }

  &__gridline {
    position: absolute;
    left: 0;
    right: 0;
    height: 1px;
    background: rgba($color-text, 0.08);

    &--base {
      background: rgba($color-text, 0.28);
    }
  }

  &__columns {
    position: relative;
    display: flex;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__column {
    flex: 1 1 0;
    min-width: 0;
    transition: background $transition-fast;

    &--self {
      background: rgba($color-accent, 0.07);
    }

    &:hover {
      background: linear-gradient(0deg, rgba($color-accent, 0.12), rgba($color-accent, 0.02));
    }
  }

  // The whole column is the target, not only the painted bar.
  &__hit {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    font: inherit;
    cursor: pointer;

    &:focus-visible {
      outline-offset: -2px;
    }
  }

  &__total {
    margin-bottom: 5px;
    font-family: $font-family-display;
    font-size: 1rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: $color-text;
  }

  &__stack {
    display: flex;
    flex-direction: column-reverse;
    width: $bar-width;
  }

  &__segment {
    display: grid;
    place-items: center;
    flex: none;
    box-sizing: border-box;
    font-size: 11px;
    font-weight: $font-weight-semibold;
    line-height: 1;
    font-variant-numeric: tabular-nums;

    &:last-child {
      border-radius: $border-radius-md $border-radius-md 0 0;
    }

    // The gap is part of the segment's height, so the column still adds up to the rating.
    &--gap {
      padding-top: 2px;
      background-clip: content-box;
    }
  }

  &__player {
    display: grid;
    justify-items: center;
    gap: 3px;
    padding: $spacing-3 $spacing-1;
    color: $color-accent;
    text-decoration: none;

    &:hover {
      color: $color-accent-light;
    }
  }

  &__name {
    max-width: 100%;
    overflow: hidden;
    font-size: $font-size-sm;
    font-weight: $font-weight-semibold;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__rank {
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: $color-text-muted;
  }
}
</style>
