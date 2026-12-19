<script setup lang="ts">
// The Player Rating as a pie of factor points with a legend, as the standings hover shows it.
import type { RatingFactorPoints } from '~/utils/ratingFactorPoints'

const props = defineProps<{ rows: RatingFactorPoints[] }>()

const total = computed(() => props.rows.reduce((sum, entry) => sum + entry.value, 0))

const background = computed(() => {
  if (total.value <= 0) return 'rgba(255, 255, 255, 0.08)'

  let currentAngle = 0
  const segments = props.rows.map((entry) => {
    const startAngle = currentAngle
    const segmentAngle = (entry.value / total.value) * 360
    const gapAngle = Math.min(3.5, segmentAngle * 0.38)
    const endAngle = startAngle + Math.max(0, segmentAngle - gapAngle)
    currentAngle += segmentAngle
    return `${entry.color} ${startAngle}deg ${endAngle}deg, rgba(12, 10, 9, 0.98) ${endAngle}deg ${currentAngle}deg`
  })
  return `conic-gradient(${segments.join(', ')})`
})
</script>

<template>
  <div class="rating-pie">
    <div class="rating-pie__pie" :style="{ background }" aria-label="Player rating points by factor">
      <span class="rating-pie__pie-value">+{{ Math.round(total) }}</span>
    </div>
    <div class="rating-pie__legend">
      <div v-for="entry in rows" :key="entry.key" class="rating-pie__legend-row">
        <span class="rating-pie__swatch" :style="{ backgroundColor: entry.color }" />
        <span class="rating-pie__label">{{ entry.label }}</span>
        <span class="rating-pie__value">
          <span>{{ Math.round(entry.value) }}</span>
          <span class="rating-pie__value-separator">/</span>
          <span>{{ Math.round(entry.maxValue) }}</span>
        </span>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.rating-pie {
  display: flex;
  align-items: center;
  gap: $spacing-4;
}

.rating-pie__pie {
  position: relative;
  display: grid;
  place-content: center;
  flex: 0 0 112px;
  width: 112px;
  aspect-ratio: 1;
  border-radius: 50%;
  text-align: center;

  &::after {
    content: '';
    position: absolute;
    inset: 24px;
    border-radius: 50%;
    background: rgba(12, 10, 9, 0.98);
  }
}

.rating-pie__pie-value {
  position: relative;
  z-index: 1;
  font-size: $font-size-sm;
  font-weight: $font-weight-bold;
  color: $color-text;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
}

.rating-pie__legend {
  display: grid;
  gap: 4px;
  min-width: 170px;
}

.rating-pie__legend-row {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}

.rating-pie__swatch {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.rating-pie__label {
  overflow: hidden;
  color: $color-text-muted;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rating-pie__value {
  display: grid;
  grid-template-columns: 4ch 1ch 4ch;
  column-gap: 5px;
  align-items: center;
  color: $color-text;
  font-variant-numeric: tabular-nums;

  span:first-child { text-align: right; }
  span:last-child { text-align: left; }
}

.rating-pie__value-separator {
  text-align: center;
}
</style>
