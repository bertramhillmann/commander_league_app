<template>
  <article class="row" :class="[`row--tier-${tier}`, { 'row--tribute': tribute, 'row--brief': brief }]" :style="{ '--art': `url(${JSON.stringify(commander.art)})` }">
    <!-- A commander as the player page shows it (pages/players/[playerId].vue, cmd-row), with
         made-up numbers: art and tier, MMR, stats, and the MMR curve drawn up to `progress`.
         The comment sits inside the root: <Transition> needs a single element. -->
    <div class="row__art">
      <div class="row__foot">
        <span v-if="tribute" class="row__tribute"><i aria-hidden="true" />Tribute</span>
        <div class="row__banner">
          <span :key="tier" class="row__emblem"><IconsTierIcon :tier="tier" :size="emblemSize" /></span>
          <span class="row__tier">
            <small>Tier</small>
            <strong :key="tier">{{ TIER_META[tier].label }}</strong>
          </span>
        </div>
      </div>
    </div>

    <div class="row__body">
      <h3 class="row__name">{{ commander.name }}</h3>
      <p class="row__ratings">
        <span class="row__mmr"><IconsMmrIcon :size="18" />{{ germanNumber(mmr, 0) }}</span>
        <span class="row__peak"><small>Peak</small><IconsMmrIcon :size="14" />{{ germanNumber(peak, 0) }}</span>
      </p>
      <div v-if="recent" class="row__recent">
        <small>Letzte Partien</small>
        <span>
          <b v-for="(place, position) in recent" :key="position" :class="`row__place--${place}`">{{ place }}</b>
        </span>
      </div>
      <dl v-if="stats" class="row__stats">
        <div><dt>Plays</dt><dd>{{ stats.plays }}</dd></div>
        <div><dt>Win %</dt><dd>{{ stats.winRate }} %</dd></div>
        <div><dt>Edge</dt><dd class="is-up">{{ signed(stats.edge, 1) }} %</dd></div>
        <div><dt>1st</dt><dd class="is-gold">{{ stats.first }}</dd></div>
        <div><dt>Last</dt><dd class="is-down">{{ stats.last }}</dd></div>
      </dl>
    </div>

    <figure class="row__chart">
      <figcaption>Form</figcaption>
      <svg :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" aria-hidden="true">
        <!-- The tiers as bands behind the curve. -->
        <template v-if="bands">
          <g v-for="band in tierBands" :key="band.tier" :class="`row__band row__band--${band.tier}`">
            <rect x="0" :y="band.top" :width="W" :height="band.bottom - band.top" />
            <line x1="0" :x2="W" :y1="band.bottom" :y2="band.bottom" />
          </g>
        </template>
        <line class="row__peak-line" x1="0" :x2="W" :y1="y(peak)" :y2="y(peak)" />
        <path class="row__line" :d="path" pathLength="1" :style="{ strokeDashoffset: 1 - progress }" />
        <circle v-if="progress > 0" class="row__head" :cx="head.x" :cy="head.y" r="5" />
      </svg>
      <span v-if="bands" class="row__labels" aria-hidden="true">
        <span v-for="band in tierBands" :key="band.tier" :style="{ top: `${((band.top + band.bottom) / 2 / H) * 100}%` }" :class="`row__label--${band.tier}`">{{ TIER_META[band.tier].label }}</span>
      </span>
    </figure>
  </article>
</template>

<script setup lang="ts">
import { COMMANDER_MMR_CONFIG } from '~/composables/useCommanderMMR'
import { germanNumber, signed } from '~/utils/introduction'
import type { DemoCard } from '~/utils/introductionDemo'
import { TIER_META, type Tier } from '~/utils/tiers'

const props = withDefaults(defineProps<{
  commander: DemoCard
  mmr: number
  peak: number
  tier: Tier
  /** The MMR after every game, oldest first. */
  curve: number[]
  /** How much of the curve is drawn, 0 to 1. */
  progress?: number
  stats?: { plays: number, winRate: number, edge: number, first: number, last: number }
  /** Placements of the latest games, oldest first. */
  recent?: number[]
  tribute?: boolean
  /** Tier bands behind the curve. */
  bands?: boolean
  /** Smaller, for a list of several. */
  brief?: boolean
}>(), { progress: 1 })

const W = 600
const H = 260
const emblemSize = computed(() => (props.brief ? 40 : 56))

// The chart's MMR range: the curve with some room, or the tiers it passes through.
const range = computed(() => {
  const low = Math.min(...props.curve)
  const high = Math.max(...props.curve, props.peak)
  const pad = (high - low) * 0.12 + 20
  return { low: low - pad, high: high + pad }
})
function y(mmr: number) {
  const { low, high } = range.value
  return H - ((mmr - low) / (high - low)) * H
}
const points = computed(() => props.curve.map((mmr, index) => ({ x: (index / (props.curve.length - 1)) * W, y: y(mmr) })))
const path = computed(() => points.value.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' '))

/** Where the drawn curve ends, for the glowing dot. */
const head = computed(() => {
  const all = points.value
  const at = props.progress * (all.length - 1)
  const from = all[Math.floor(at)]!
  const to = all[Math.min(all.length - 1, Math.ceil(at))]!
  const part = at - Math.floor(at)
  return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }
})

const tierBands = computed(() => {
  const { low, high } = range.value
  const tiers = COMMANDER_MMR_CONFIG.tiers
  return tiers
    .map((entry, index) => ({ tier: entry.tier as Tier, from: entry.minMMR, to: index ? tiers[index - 1]!.minMMR : Infinity }))
    .filter(band => band.to > low && band.from < high)
    .map(band => ({ tier: band.tier, top: Math.max(0, y(Math.min(band.to, high))), bottom: Math.min(H, y(Math.max(band.from, low))) }))
})
</script>

<style lang="scss" scoped>
$counting: #72d6a2;

.row {
  --tier-color: #{$color-accent};
  --tier-glow: #{rgba($color-accent, 0.5)};

  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1fr) minmax(0, 1.1fr);
  min-height: 15rem;
  overflow: hidden;
  isolation: isolate;
  background: #050404;
  text-align: left;

  // The art, faint, behind body and chart.
  &::before {
    content: '';
    position: absolute;
    inset: 0 0 0 30%;
    z-index: -1;
    background: var(--art) center 25% / cover;
    filter: saturate(0.75) brightness(0.6);
    opacity: 0.35;
    mask-image: linear-gradient(90deg, transparent, #000 60%);
  }

  @each $tier, $color in (
    'god': $tier-god-color,
    'legend': $tier-legend-color,
    'diamond': $tier-diamond-color,
    'platinum': $tier-platinum-color,
    'gold': $tier-gold-color,
    'silver': $tier-silver-color,
    'bronze': $tier-bronze-color,
    'trash': #d85b72,
  ) {
    &--tier-#{$tier} {
      --tier-color: #{$color};
      --tier-glow: #{rgba($color, 0.55)};
    }
  }

  // Counts toward the player rating: a green frame with a shimmer running round it.
  &--tribute::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 5;
    padding: 2px;
    background:
      conic-gradient(from var(--row-shimmer), transparent 0turn, transparent 0.6turn, rgba($counting, 0.9) 0.72turn, #eafff3 0.76turn, rgba($counting, 0.9) 0.8turn, transparent 0.92turn),
      rgba($counting, 0.35);
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
    animation: row-shimmer 4s linear infinite;
    pointer-events: none;
  }
}

.row__art {
  position: relative;
  overflow: hidden;
  border-right: 1px solid rgba($color-accent, 0.18);
  background: #0b0908 var(--art) center 20% / cover;
  container-type: inline-size;

  &::before,
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
  }

  // The tier's glow rising from below, the art darkened under the banner.
  &::before {
    background: radial-gradient(120% 55% at 30% 105%, var(--tier-glow), transparent 70%);
    opacity: 0.6;
    transition: background 0.4s ease;
  }

  &::after {
    background: linear-gradient(180deg, transparent 40%, rgba(5, 4, 4, 0.6) 68%, rgba(5, 4, 4, 0.96) 100%);
  }
}

.row__foot {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.row__tribute {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin: 0 0 $spacing-2 $spacing-4;
  padding: 3px 9px;
  border: 1px solid rgba($counting, 0.55);
  background: rgba(5, 4, 4, 0.78);
  color: $counting;
  @include ui-label(0.58rem);
  letter-spacing: 0.3em;

  i {
    width: 6px;
    height: 6px;
    background: $counting;
    transform: rotate(45deg);
  }
}

.row__banner {
  position: relative;
  align-self: stretch;
  display: flex;
  align-items: center;
  gap: $spacing-3;
  padding: $spacing-3 $spacing-4 $spacing-4;

  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: $spacing-4;
    right: $spacing-4;
    height: 1px;
    background: linear-gradient(90deg, transparent, var(--tier-color) 25%, var(--tier-color) 75%, transparent);
    opacity: 0.75;
  }
}

// A new tier lands with a flare.
.row__emblem {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  animation: row-tier-up 0.6s cubic-bezier(0.2, 0.8, 0.3, 1.2);

  &::before {
    content: '';
    position: absolute;
    inset: -8px;
    border-radius: 50%;
    background: radial-gradient(circle, var(--tier-glow) 0%, transparent 68%);
    animation: row-aura 3.2s ease-in-out infinite;
  }

  img {
    position: relative;
    filter: drop-shadow(0 0 10px var(--tier-glow)) drop-shadow(0 4px 8px rgba(0, 0, 0, 0.85));
  }
}

.row__tier {
  display: grid;
  gap: 2px;
  min-width: 0;

  small {
    @include ui-label(0.56rem);
    letter-spacing: 0.34em;
    color: rgba($color-text, 0.7);
  }

  strong {
    background: linear-gradient(180deg, #fff 0%, var(--tier-color) 55%, color-mix(in srgb, var(--tier-color) 55%, #000) 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    filter: drop-shadow(0 0 12px var(--tier-glow)) drop-shadow(0 2px 2px rgba(0, 0, 0, 0.9));
    font-family: $font-family-display;
    font-size: min(1.5rem, 11cqi);
    font-weight: $font-weight-bold;
    line-height: 1;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    white-space: nowrap;
    animation: row-tier-up 0.6s cubic-bezier(0.2, 0.8, 0.3, 1.2);
  }
}

.row__body {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
  min-width: 0;
  padding: $spacing-4 $spacing-4 0;
}

.row__name {
  color: #f6eddc;
  font-family: $font-family-display;
  font-size: clamp(1.1rem, 1.7vw, 1.6rem);
  font-weight: $font-weight-semibold;
  line-height: 1.05;
  letter-spacing: 0.03em;
  text-shadow: 0 3px 18px rgba(0, 0, 0, 0.9);
}

.row__ratings {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-1 $spacing-4;
  font-family: $font-family-display;
  font-weight: $font-weight-semibold;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.row__mmr,
.row__peak {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.row__mmr {
  color: $counting;
  font-size: 1.3rem;
  text-shadow: 0 0 18px rgba($counting, 0.3);
}

.row__peak {
  color: rgba($counting, 0.8);
  font-size: 1rem;

  small {
    margin-right: 2px;
    color: $color-text-muted;
    font-family: $font-family-base;
    font-size: 0.64rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
}

// The latest placements: wins gilt, last places red.
.row__recent {
  display: grid;
  gap: 4px;
  margin-top: $spacing-2;

  small {
    @include ui-label(0.56rem);
    color: $color-text-muted;
  }

  span {
    display: flex;
    gap: 4px;
  }

  b {
    display: grid;
    place-items: center;
    width: 1.6rem;
    height: 1.6rem;
    border: 1px solid $border-color;
    background: rgba(10, 9, 8, 0.8);
    color: $color-text-muted;
    font-family: $font-family-display;
    font-size: 0.85rem;
    font-weight: $font-weight-semibold;
  }

  .row__place--1 {
    border-color: rgba($color-accent, 0.6);
    background: linear-gradient(180deg, rgba($color-accent, 0.3), rgba(10, 9, 8, 0.8));
    color: $color-accent-light;
  }

  .row__place--4 {
    border-color: rgba($color-alert, 0.45);
    color: $color-alert;
  }
}

.row__stats {
  display: grid;
  grid-template-columns: repeat(5, auto);
  margin-top: auto;
  border-top: 1px solid $border-color;

  div {
    padding: $spacing-2 $spacing-2 $spacing-3 0;
  }

  dt {
    @include ui-label(0.56rem);
    color: $color-text-muted;
  }

  dd {
    font-family: $font-family-ui;
    font-weight: $font-weight-semibold;
    font-variant-numeric: tabular-nums;

    &.is-up { color: $color-mmr; }
    &.is-down { color: $color-alert; }
    &.is-gold { color: $color-accent; }
  }
}

.row__chart {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: $spacing-1;
  min-width: 0;
  margin: 0;
  padding: $spacing-3 $spacing-4 $spacing-3 $spacing-2;

  figcaption {
    @include ui-label(0.62rem);
    color: $color-accent;
  }

  // Fills the cell: its viewBox would otherwise make it as tall as its width demands.
  svg {
    flex: 1 1 0;
    width: 100%;
    height: 0;
    min-height: 6rem;
    overflow: visible;
  }
}

.row__band {
  rect { fill: currentColor; opacity: 0.08; }
  line { stroke: currentColor; stroke-width: 1; stroke-dasharray: 3 5; opacity: 0.45; vector-effect: non-scaling-stroke; }
}

.row__peak-line {
  stroke: $color-accent;
  stroke-width: 1;
  stroke-dasharray: 5 4;
  opacity: 0.55;
  vector-effect: non-scaling-stroke;
}

.row__line {
  fill: none;
  stroke: $color-accent;
  stroke-width: 2.2;
  stroke-linejoin: round;
  stroke-dasharray: 1;
  vector-effect: non-scaling-stroke;
  filter: drop-shadow(0 0 4px rgba($color-accent, 0.5));
}

.row__head {
  fill: #fff6dd;
  filter: drop-shadow(0 0 6px $color-accent-light);
}

.row__labels {
  position: absolute;
  inset: calc(#{$spacing-3} + 0.9rem) $spacing-4 $spacing-3 auto;
  pointer-events: none;

  span {
    position: absolute;
    right: 0;
    @include ui-label(0.52rem);
    transform: translateY(-50%);
    opacity: 0.8;
  }
}

@each $tier, $color in (
  'god': $tier-god-color,
  'legend': $tier-legend-color,
  'diamond': $tier-diamond-color,
  'platinum': $tier-platinum-color,
  'gold': $tier-gold-color,
  'silver': $tier-silver-color,
  'bronze': $tier-bronze-color,
  'trash': #d85b72,
) {
  .row__band--#{$tier} { color: $color; }
  .row__label--#{$tier} { color: $color; }
}

// In a list of several: lower, without the stats.
.row--brief {
  min-height: 7.5rem;

  .row__banner {
    padding: $spacing-2 $spacing-3 $spacing-3;
  }

  .row__body {
    padding: $spacing-3 $spacing-3 0;
  }

  .row__name {
    font-size: clamp(0.95rem, 1.3vw, 1.2rem);
  }

  .row__mmr {
    font-size: 1.1rem;
  }

  .row__chart svg {
    min-height: 3.5rem;
  }
}

// Narrow: the art on top with the banner, name and MMR beside the chart below.
@media (max-width: #{$breakpoint-lg - 1px}) {
  .row {
    grid-template: 'art art' minmax(7.5rem, 22dvh) 'body chart' auto / minmax(0, 1fr) minmax(0, 1fr);
    min-height: 0;

    &::before {
      display: none;
    }
  }

  .row__art {
    grid-area: art;
    border-right: 0;
  }

  .row__body {
    grid-area: body;
    padding: $spacing-3 $spacing-3 $spacing-3;
  }

  .row__chart {
    grid-area: chart;
    padding: $spacing-3 $spacing-3 $spacing-3 0;

    svg {
      min-height: 4.5rem;
    }
  }

  .row__stats,
  .row__recent,
  .row__labels {
    display: none;
  }

  .row--brief {
    grid-template: 'art body' auto 'art chart' auto / minmax(0, 0.8fr) minmax(0, 1fr);

    .row__art {
      min-height: 7rem;
    }

    .row__body {
      padding-bottom: 0;
    }

    .row__chart {
      padding: 0 $spacing-3 $spacing-2;

      figcaption {
        display: none;
      }

      svg {
        min-height: 2.6rem;
      }
    }
  }
}

@property --row-shimmer {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes row-shimmer {
  to { --row-shimmer: 360deg; }
}

@keyframes row-aura {
  0%, 100% { opacity: 0.6; transform: scale(0.95); }
  50% { opacity: 1; transform: scale(1.08); }
}

@keyframes row-tier-up {
  from {
    opacity: 0;
    transform: scale(1.6);
    filter: brightness(2.5);
  }
}

@media (prefers-reduced-motion: reduce) {
  .row--tribute::after,
  .row__emblem,
  .row__emblem::before,
  .row__tier strong {
    animation: none;
  }
}
</style>
