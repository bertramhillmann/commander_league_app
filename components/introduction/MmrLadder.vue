<template>
  <IntroductionChapter
    layout="stack"
    eyebrow="Commander-MMR"
    title="Die Kraftprobe der Commander"
    :lead="`Jeder Commander startet bei ${germanNumber(start)} MMR und muss sich Partie für Partie beweisen: Siege tragen ihn die Tiers hinauf, Niederlagen werfen ihn zurück. Wie weit schafft es deiner?`"
  >
    <div class="ladder" :class="{ 'ladder--live': active }">
      <!-- The field: the league's other commanders, around the one in the spotlight. -->
      <div class="ladder__crowd" aria-hidden="true">
        <span
          v-for="rival in CROWD"
          :key="rival.key"
          class="ladder__rival"
          :class="[`ladder__rival--${rival.side}`, `tone--${tierOf(rival.mmr)}`, { 'ladder__rival--far': rival.far }]"
          :style="{
            '--art': `url(${JSON.stringify(DEMO_COMMANDERS[rival.key].art)})`,
            '--off': `${rival.off}rem`,
            '--top': `${rival.top}%`,
            '--width': `${rival.width}rem`,
            '--rot': `${rival.rot}deg`,
            '--delay': `${rival.delay}s`,
          }"
        >
          <span class="ladder__badge"><IconsTierIcon :tier="tierOf(rival.mmr)" :size="18" />{{ germanNumber(rival.mmr, 0) }}</span>
        </span>
      </div>

      <!-- In the spotlight, one after another: a climb to Diamond, one to Gold, one to God. -->
      <Transition name="ladder-swap" mode="out-in">
        <IntroductionCommanderRow
          :key="showcase.key"
          :commander="DEMO_COMMANDERS[showcase.key]"
          :mmr="mmr"
          :peak="peak"
          :tier="tier"
          :curve="showcase.curve"
          :progress="progress"
          :stats="showcase.stats"
          :recent="showcase.recent"
          tribute
          bands
        />
      </Transition>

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

type CommanderKey = keyof typeof DEMO_COMMANDERS

const props = defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const start = getInitialCommanderMMR()

// Made up: three seasons of ups and downs, each from the start value to its tier.
const SHOWCASES: {
  key: CommanderKey
  curve: number[]
  stats: { plays: number, winRate: number, edge: number, first: number, last: number }
  recent: number[]
  /** How long the climb takes, in ms. */
  duration: number
}[] = [
  {
    key: 'ellivere', // to Diamond
    curve: [start, 1471, 1523, 1566, 1540, 1602, 1655, 1618, 1689, 1742, 1706, 1771, 1830, 1797, 1864, 1918, 1889, 1952, 2008, 1975, 2049, 2077, 2052, 2041],
    stats: { plays: 38, winRate: 37, edge: 9.8, first: 14, last: 6 },
    recent: [2, 1, 3, 1, 1, 2, 4, 1, 2, 1],
    duration: 5200,
  },
  {
    key: 'lightPaws', // to Gold
    curve: [start, 1532, 1494, 1458, 1511, 1563, 1529, 1590, 1641, 1604, 1662, 1631, 1697, 1745, 1712, 1771, 1823, 1786, 1760, 1788],
    stats: { plays: 27, winRate: 30, edge: 3.1, first: 8, last: 7 },
    recent: [3, 1, 2, 4, 2, 1, 3, 2, 1, 2],
    duration: 4600,
  },
  {
    key: 'maralen', // to God
    curve: [
      start, 1528, 1489, 1544, 1602, 1577, 1641, 1690, 1652, 1718, 1776, 1741, 1805, 1868, 1832, 1897, 1950,
      1913, 1988, 2042, 2011, 2087, 2140, 2108, 2186, 2241, 2203, 2279, 2338, 2306, 2384, 2452, 2419, 2431,
    ],
    stats: { plays: 61, winRate: 48, edge: 18.2, first: 29, last: 4 },
    recent: [1, 1, 2, 1, 3, 1, 1, 2, 1, 1],
    duration: 6800,
  },
]

// The rest of the field, left and right of the spotlight. off: how far out from the row's
// edge (negative: tucked behind it), top: % of the ladder's height, far: smaller and dimmer.
const CROWD: { key: CommanderKey, mmr: number, side: 'left' | 'right', off: number, top: number, width: number, rot: number, far?: boolean, delay: number }[] = [
  { key: 'atraxa', mmr: 2231, side: 'left', off: -2.5, top: -10, width: 13, rot: -5, delay: 0 },
  { key: 'isshin', mmr: 1902, side: 'left', off: 7, top: 18, width: 10, rot: 4, far: true, delay: -3.1 },
  { key: 'gishath', mmr: 2104, side: 'left', off: -1.5, top: 36, width: 14, rot: 3, delay: -5.4 },
  { key: 'zimone', mmr: 1488, side: 'left', off: 8, top: 64, width: 9.5, rot: -3, far: true, delay: -1.7 },
  { key: 'yarok', mmr: 1706, side: 'left', off: 1, top: 80, width: 11, rot: -6, delay: -6.6 },
  { key: 'niv', mmr: 2268, side: 'right', off: -2, top: -6, width: 13, rot: 5, delay: -2.2 },
  { key: 'tergrid', mmr: 2017, side: 'right', off: 7.5, top: 22, width: 10, rot: -4, far: true, delay: -4.8 },
  { key: 'ghalta', mmr: 1812, side: 'right', off: -1.5, top: 42, width: 14, rot: -3, delay: -0.9 },
  { key: 'jodah', mmr: 1544, side: 'right', off: 8, top: 68, width: 9.5, rot: 4, far: true, delay: -6.1 },
  { key: 'teysa', mmr: 1968, side: 'right', off: 1, top: 82, width: 11, rot: 6, delay: -3.7 },
]

const tierOf = (mmr: number) => getCommanderTierFromMMR(mmr)

// Bottom to top, Bronze to God.
const tiers = [...COMMANDER_MMR_CONFIG.tiers].reverse().filter(entry => entry.tier !== 'trash')

const shown = ref(0)
const showcase = computed(() => SHOWCASES[shown.value]!)

const progress = ref(1)
const at = computed(() => progress.value * (showcase.value.curve.length - 1))
const mmr = computed(() => {
  const curve = showcase.value.curve
  const from = curve[Math.floor(at.value)]!
  const to = curve[Math.min(curve.length - 1, Math.ceil(at.value))]!
  return Math.round(from + (to - from) * (at.value - Math.floor(at.value)))
})
const peak = computed(() => Math.max(mmr.value, ...showcase.value.curve.slice(0, Math.floor(at.value) + 1)))
const tier = computed(() => getCommanderTierFromMMR(mmr.value))
const reached = (minimum: number) => peak.value >= minimum

// While on screen: climb, hold at the top, hand the spotlight on, and round again.
const HOLD = 2600
const SWAP = 420
let frame = 0
let timer: ReturnType<typeof setTimeout> | undefined
let still = false

function stop() {
  cancelAnimationFrame(frame)
  clearTimeout(timer)
}

function climb() {
  const began = performance.now()
  const duration = showcase.value.duration
  const tick = (now: number) => {
    progress.value = Math.min(1, (now - began) / duration)
    if (progress.value < 1) frame = requestAnimationFrame(tick)
    else timer = setTimeout(handOn, HOLD)
  }
  frame = requestAnimationFrame(tick)
}

function handOn() {
  shown.value = (shown.value + 1) % SHOWCASES.length
  if (still) {
    // Reduced motion: no climb, just the next one, finished.
    timer = setTimeout(handOn, HOLD * 2)
    return
  }
  progress.value = 0
  // After the old row has gone.
  timer = setTimeout(climb, SWAP)
}

function begin() {
  stop()
  shown.value = 0
  if (still) {
    progress.value = 1
    timer = setTimeout(handOn, HOLD * 2)
    return
  }
  progress.value = 0
  climb()
}

onMounted(() => {
  still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  watch(() => props.active, (active) => {
    if (active) begin()
    else stop()
  }, { immediate: true })
})
onBeforeUnmount(stop)
</script>

<style lang="scss" scoped>
.ladder {
  position: relative;
  isolation: isolate;
  display: grid;
  gap: $spacing-3;

  :deep(.row) {
    border: 1px solid rgba($color-accent, 0.2);
    box-shadow: 0 1.5rem 3.5rem -1rem #000, 0 0 0 1px #000;
  }
}

// The field: wider than the chapter, cut off by the screen's edges.
.ladder__crowd {
  --bleed: 30rem;

  position: absolute;
  inset: -3rem calc(var(--bleed) * -1);
  z-index: -1;
  pointer-events: none;
  mask-image: linear-gradient(90deg, transparent, #000 20%, #000 80%, transparent);
}

.ladder__rival {
  position: absolute;
  top: calc(3rem + (100% - 6rem) * var(--top) / 100);
  width: var(--width);
  aspect-ratio: 4 / 3;
  border: 1px solid color-mix(in srgb, var(--tone) 45%, transparent);
  background: #0b0908 var(--art) center 25% / cover;
  box-shadow: 0 1rem 2.5rem -0.5rem #000, 0 0 1.6rem -0.6rem var(--tone);
  opacity: 0.5;
  transform: rotate(var(--rot));
  animation: ladder-float 9s ease-in-out var(--delay) infinite paused;

  // Darker towards the foot, under the badge.
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, transparent 45%, rgba(5, 4, 4, 0.9));
  }

  &--left {
    right: calc(100% - var(--bleed) + var(--off));
  }

  &--right {
    left: calc(100% - var(--bleed) + var(--off));
  }

  &--far {
    z-index: -1;
    opacity: 0.3;
    filter: blur(1.5px) saturate(0.7);
    animation-duration: 12s;
  }

  .ladder--live & {
    animation-play-state: running;
  }
}

.ladder__badge {
  position: absolute;
  left: 8px;
  bottom: 6px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #f6eddc;
  font-family: $font-family-display;
  font-size: 0.85rem;
  font-weight: $font-weight-semibold;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 4px #000;
}

// Handing on the spotlight: the old one sinks back, the next steps forward.
.ladder-swap-enter-active,
.ladder-swap-leave-active {
  transition: opacity 0.38s ease, transform 0.38s cubic-bezier(0.2, 0.8, 0.3, 1), filter 0.38s ease;
}

.ladder-swap-leave-to {
  opacity: 0;
  transform: scale(0.94);
  filter: blur(6px) brightness(0.6);
}

.ladder-swap-enter-from {
  opacity: 0;
  transform: scale(1.04);
  filter: blur(6px) brightness(1.6);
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
    background: rgba(10, 9, 8, 0.92);
    color: $color-text-muted;
    // Dimmed by colour, not opacity: the field behind must not shine through.
    filter: grayscale(0.8) brightness(0.5);
    transition: filter 0.3s ease, border-color 0.3s ease, background 0.3s ease;

    &.is-reached {
      filter: none;
    }

    &.is-now {
      border-color: var(--tone);
      background: linear-gradient(180deg, color-mix(in srgb, var(--tone) 24%, #0a0908), rgba(10, 9, 8, 0.95));
      color: $color-text;
    }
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
  .tone--#{$tier} { --tone: #{$color}; }
}

@media (min-width: $breakpoint-lg) {
  .ladder :deep(.row) {
    height: min(19rem, 36dvh);
  }
}

// Phones: no room for the field; the tier strip as icons only.
@media (max-width: #{$breakpoint-lg - 1px}) {
  .ladder__crowd {
    display: none;
  }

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

@keyframes ladder-float {
  0%, 100% { transform: translateY(-7px) rotate(var(--rot)); }
  50% { transform: translateY(7px) rotate(calc(var(--rot) * 0.6)); }
}

@media (prefers-reduced-motion: reduce) {
  .ladder__rival {
    animation: none;
  }

  .ladder-swap-enter-active,
  .ladder-swap-leave-active {
    transition: none;
  }
}
</style>
