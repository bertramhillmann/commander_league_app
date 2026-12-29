<template>
  <IntroductionChapter
    layout="stack"
    eyebrow="Commander-MMR"
    title="Die Kraftprobe der Commander"
    :lead="`Jeder Commander startet bei ${germanNumber(start)} MMR und muss sich Partie für Partie beweisen: Siege tragen ihn die Tiers hinauf, Niederlagen werfen ihn zurück. Schafft es deiner bis Legend?`"
  >
    <div class="ladder">
      <!-- An example: Maralen's climb, played back from the first game to Legend. -->
      <IntroductionCommanderRow
        :commander="DEMO_COMMANDERS.maralen"
        :mmr="mmr"
        :peak="peak"
        :tier="tier"
        :curve="CURVE"
        :progress="progress"
        :stats="{ plays: 52, winRate: 42, edge: 14.6, first: 22, last: 5 }"
        :recent="[1, 2, 1, 4, 1, 3, 1, 2, 1, 1]"
        tribute
        bands
      />
      <ol class="ladder__tiers" aria-label="Die Tiers, von unten nach oben">
        <li
          v-for="entry in tiers"
          :key="entry.tier"
          :class="[`tone--${entry.tier}`, { 'is-reached': reached(entry.minMMR), 'is-now': entry.tier === tier }]"
        >
          <IconsTierIcon :tier="entry.tier" :size="26" />
          <span>{{ entry.label }}</span>
          <small>{{ entry.minMMR > 0 ? germanNumber(entry.minMMR, 0) : '' }}</small>
        </li>
      </ol>
    </div>
    <template #notes>
      <ul>
        <li><strong>Rauf und runter.</strong> Ein Sieg gegen einen starken Tisch katapultiert dich nach oben, eine Pleite gegen schwächere kostet richtig.</li>
        <li><strong>Jeder Commander für sich.</strong> Spielst du mehrere Decks, kämpft sich jedes einzeln durch die Tiers.</li>
        <li><strong>Legend und God</strong> erreichen nur die wenigsten. Dein Bestwert bleibt dir, auch nach einem schlechten Abend.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { COMMANDER_MMR_CONFIG, getCommanderTierFromMMR, getInitialCommanderMMR } from '~/composables/useCommanderMMR'
import { germanNumber } from '~/utils/introduction'
import { DEMO_COMMANDERS } from '~/utils/introductionDemo'

const props = defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const start = getInitialCommanderMMR()
// Made up: a season of ups and downs, from the start value to Legend.
const CURVE = [
  start, 1528, 1489, 1544, 1602, 1577, 1641, 1690, 1652, 1718, 1776, 1741, 1805, 1868, 1832,
  1897, 1950, 1913, 1988, 2042, 2011, 2087, 2140, 2108, 2186, 2241, 2311, 2262, 2246,
]

// Bottom to top, as far as the climb goes and one beyond.
const tiers = [...COMMANDER_MMR_CONFIG.tiers].reverse().filter(entry => entry.tier !== 'trash')

const progress = ref(1)
const at = computed(() => progress.value * (CURVE.length - 1))
const mmr = computed(() => {
  const from = CURVE[Math.floor(at.value)]!
  const to = CURVE[Math.min(CURVE.length - 1, Math.ceil(at.value))]!
  return Math.round(from + (to - from) * (at.value - Math.floor(at.value)))
})
const peak = computed(() => Math.max(mmr.value, ...CURVE.slice(0, Math.floor(at.value) + 1)))
const tier = computed(() => getCommanderTierFromMMR(mmr.value))
const reached = (minimum: number) => peak.value >= minimum

// The climb plays once each time the chapter comes on screen.
let frame = 0
function climb() {
  cancelAnimationFrame(frame)
  const began = performance.now()
  const DURATION = 6500
  const tick = (now: number) => {
    const t = Math.min(1, (now - began) / DURATION)
    progress.value = t
    if (t < 1) frame = requestAnimationFrame(tick)
  }
  progress.value = 0
  frame = requestAnimationFrame(tick)
}

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  watch(() => props.active, (active) => {
    if (active) climb()
  }, { immediate: true })
})
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<style lang="scss" scoped>
.ladder {
  display: grid;
  gap: $spacing-3;

  :deep(.row) {
    border: 1px solid rgba($color-accent, 0.2);
    box-shadow: 0 1.5rem 3.5rem -1rem #000;
  }
}

// The tiers in a row: the ones reached lit, the current one glowing.
.ladder__tiers {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  gap: 4px;
  padding: 0;
  list-style: none;

  li {
    display: grid;
    justify-items: center;
    gap: 2px;
    padding: $spacing-2 2px;
    border: 1px solid $border-color;
    background: rgba(10, 9, 8, 0.8);
    color: $color-text-muted;
    opacity: 0.45;
    filter: grayscale(0.8);
    transition: opacity 0.3s ease, filter 0.3s ease, border-color 0.3s ease, background 0.3s ease;

    &.is-reached {
      opacity: 1;
      filter: none;
    }

    &.is-now {
      border-color: var(--tone);
      background: linear-gradient(180deg, color-mix(in srgb, var(--tone) 24%, transparent), rgba(10, 9, 8, 0.85));
      color: $color-text;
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
  ) {
    .tone--#{$tier} { --tone: #{$color}; }
  }

  span {
    @include ui-label(0.6rem);
    letter-spacing: 0.12em;
  }

  small {
    font-size: 0.66rem;
    font-variant-numeric: tabular-nums;
  }
}

@media (min-width: $breakpoint-lg) {
  .ladder :deep(.row) {
    height: min(19rem, 36dvh);
  }
}

// Phones: the tier strip as icons only.
@media (max-width: #{$breakpoint-lg - 1px}) {
  .ladder__tiers {
    li {
      padding: 6px 0;
    }

    span,
    small {
      display: none;
    }
  }
}

@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 700px) {
  .ladder__tiers {
    display: none;
  }
}
</style>
