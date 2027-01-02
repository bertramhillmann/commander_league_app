<template>
  <IntroductionChapter
    layout="stack"
    eyebrow="Commander-MMR"
    title="Kräftemessen der Legenden"
    :lead="`Jeder neue Commander startet bei ${germanNumber(start)} MMR und muss sich Partie für Partie beweisen: Siege tragen ihn die Tiers hinauf, Niederlagen werfen ihn zurück. Wie weit schafft es deiner?`"
  >
    <div class="ladder">
      <div ref="stage" class="ladder__stage">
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

        <!-- Each new tier: a light bursting off the frame; Legend and God with a flash and a second wave. -->
        <div v-if="burst" :key="burst.id" class="ladder__burst" :class="[`tone--${burst.tier}`, `ladder__burst--${burst.weight}`]" aria-hidden="true">
          <i class="ladder__ring" />
          <template v-if="burst.weight !== 'minor'">
            <i class="ladder__ring ladder__ring--late" />
            <i class="ladder__flash" />
          </template>
        </div>
        <!-- Up there, the frame keeps glowing; God's light runs round it, rays turning behind. -->
        <div v-if="crowned" class="ladder__crown" :class="`tone--${tier}`" aria-hidden="true" />
        <div v-if="tier === 'god'" class="ladder__rays" aria-hidden="true" />
      </div>

      <ol class="ladder__tiers" aria-label="Die Tiers, von unten nach oben">
        <li
          v-for="entry in tiers"
          :key="entry.tier"
          :class="[`tone--${entry.tier}`, { 'is-reached': reached(entry.minMMR), 'is-now': entry.tier === tier, 'is-new': entry.tier === burst?.tier }]"
        >
          <IconsTierIcon :tier="entry.tier" :size="26" />
          <span>{{ entry.label }}</span>
          <small>{{ entry.minMMR > 0 ? germanNumber(entry.minMMR, 0) : '' }}</small>
        </li>
      </ol>
    </div>
    <!-- Desktop: the league's giants towering behind the climb, merged into one dark backdrop. -->
    <template #backdrop>
      <div class="colossi" :class="[{ 'colossi--live': active }, crowned && `colossi--${tier}`]">
        <div
          v-for="giant in GIANTS"
          :key="giant.key"
          class="colossi__giant"
          :class="`colossi__giant--${giant.place}`"
          :style="{ backgroundImage: `url(${JSON.stringify(DEMO_COMMANDERS[giant.key].art)})`, backgroundPosition: giant.focus }"
        />
        <!-- Each new climb wakes them for a moment. -->
        <div :key="shown" class="colossi__flare" />
        <!-- Legend and God light them up in the tier's colour. -->
        <div
          v-if="burst && burst.weight !== 'minor'" :key="`burst-${burst.id}`"
          class="colossi__flare colossi__flare--burst" :class="[`tone--${burst.tier}`, `colossi__flare--${burst.weight}`]"
        />
      </div>
    </template>
    <template #notes>
      <ul>
        <li><strong>Ausgeklügeltes MMR-System.</strong> Ein Sieg gegen einen starken Pod katapultiert dich in unbekannte Sphären, eine Niederlage gegen schwächere kostet richtig.</li>
        <li><strong>4 Seasons, 4 Commander.</strong> Jeder deiner Commander muss sich in mindestens 8 Matches behaupten, um als Tribut auserkoren zu werden.</li>
        <li><strong>God-Tier</strong> ist bisher nie erreicht worden. Hast du das Zeug dazu, eine Legende zu formen?</li>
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
  /** How long it stays at the top before the next one, in ms. */
  hold?: number
}[] = [
  {
    key: 'ellivere', // to Diamond
    curve: [start, 1471, 1523, 1566, 1540, 1602, 1655, 1618, 1689, 1742, 1706, 1771, 1830, 1797, 1864, 1918, 1889, 1952, 2008, 1975, 2049, 2077, 2052, 2041],
    stats: { plays: 38, winRate: 37, edge: 9.8, first: 14, last: 6 },
    recent: [2, 1, 3, 1, 1, 2, 4, 1, 2, 1],
    duration: 3800,
  },
  {
    key: 'lightPaws', // to Gold
    curve: [start, 1532, 1494, 1458, 1511, 1563, 1529, 1590, 1641, 1604, 1662, 1631, 1697, 1745, 1712, 1771, 1823, 1786, 1760, 1788],
    stats: { plays: 27, winRate: 30, edge: 3.1, first: 8, last: 7 },
    recent: [3, 1, 2, 4, 2, 1, 3, 2, 1, 2],
    duration: 3300,
  },
  {
    key: 'maralen', // to God
    curve: [
      start, 1528, 1489, 1544, 1602, 1577, 1641, 1690, 1652, 1718, 1776, 1741, 1805, 1868, 1832, 1897, 1950,
      1913, 1988, 2042, 2011, 2087, 2140, 2108, 2186, 2241, 2203, 2279, 2338, 2306, 2384, 2452, 2419, 2431,
    ],
    stats: { plays: 61, winRate: 48, edge: 18.2, first: 29, last: 4 },
    recent: [1, 1, 2, 1, 3, 1, 1, 2, 1, 1],
    duration: 4800,
    // God earns a longer look.
    hold: 3400,
  },
]

// The giants behind it all, outermost the largest and nearest. focus: where the figure stands in its art.
const GIANTS: { key: CommanderKey, place: 'far-left' | 'left' | 'right' | 'far-right', focus: string }[] = [
  { key: 'sheoldred', place: 'far-left', focus: '47% 20%' },
  { key: 'eleshNorn', place: 'left', focus: '50% 25%' },
  { key: 'atraxa', place: 'right', focus: '52% 20%' },
  { key: 'valgavoth', place: 'far-right', focus: '50% 30%' },
]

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
const crowned = computed(() => tier.value === 'legend' || tier.value === 'god')

// ── Reaching a new tier ──────────────────────────────────────────────────────
// Every tier a climb reaches for the first time lands with a burst of light off the frame and
// a jolt. Legend and God hit harder: a flash, a second wave, a real shake, the giants lighting
// up, and the climb stops for a heartbeat so the moment can land.
type Weight = 'minor' | 'legend' | 'god'
const RANK = new Map(tiers.map((entry, index) => [entry.tier, index]))
const peakTier = computed(() => getCommanderTierFromMMR(peak.value))
const burst = ref<{ id: number, tier: string, weight: Weight }>()
const stage = ref<HTMLElement | null>(null)
let bursts = 0

/** How long the climb stands still on reaching the tier, in ms. */
const HIT_STOP: Record<Weight, number> = { minor: 0, legend: 450, god: 750 }
const SHAKES: Record<Weight, { frames: Keyframe[], duration: number }> = {
  minor: {
    frames: [{ transform: 'none' }, { transform: 'translateY(-3px) scale(1.006)' }, { transform: 'none' }],
    duration: 260,
  },
  legend: {
    frames: [
      { transform: 'scale(1.014)' }, { transform: 'translate(-5px, 2px)' }, { transform: 'translate(5px, -2px)' },
      { transform: 'translate(-4px, -1px)' }, { transform: 'translate(3px, 2px)' }, { transform: 'translate(-1px, 0)' }, { transform: 'none' },
    ],
    duration: 480,
  },
  god: {
    frames: [
      { transform: 'scale(1.024)' }, { transform: 'translate(-8px, 3px) rotate(-0.35deg)' }, { transform: 'translate(8px, -3px) rotate(0.35deg)' },
      { transform: 'translate(-6px, -2px) rotate(-0.2deg)' }, { transform: 'translate(5px, 3px) rotate(0.2deg)' },
      { transform: 'translate(-3px, -1px)' }, { transform: 'translate(2px, 1px)' }, { transform: 'none' },
    ],
    duration: 720,
  },
}

watch(peakTier, (now, before) => {
  // Only on the way up, within one climb: a new showcase starts low again.
  if (still || !props.active || progress.value === 0 || (RANK.get(now) ?? -1) <= (RANK.get(before) ?? -1)) return
  const weight: Weight = now === 'god' ? 'god' : now === 'legend' ? 'legend' : 'minor'
  burst.value = { id: ++bursts, tier: now, weight }
  if (HIT_STOP[weight]) {
    frozenUntil = performance.now() + HIT_STOP[weight]
    clock += HIT_STOP[weight]
  }
  const shake = SHAKES[weight]
  stage.value?.animate(shake.frames, { duration: shake.duration, easing: 'cubic-bezier(0.36, 0.07, 0.19, 0.97)' })
})

// While on screen: climb, hold at the top, hand the spotlight on, and round again.
const HOLD = 1700
const SWAP = 320
let frame = 0
let timer: ReturnType<typeof setTimeout> | undefined
let still = false
/** When the climb began, moved on by every stand-still. */
let clock = 0
let frozenUntil = 0

function stop() {
  cancelAnimationFrame(frame)
  clearTimeout(timer)
}

function climb() {
  clock = performance.now()
  frozenUntil = 0
  const duration = showcase.value.duration
  const tick = (now: number) => {
    if (now >= frozenUntil) progress.value = Math.min(1, (now - clock) / duration)
    if (progress.value < 1) frame = requestAnimationFrame(tick)
    else timer = setTimeout(handOn, showcase.value.hold ?? HOLD)
  }
  frame = requestAnimationFrame(tick)
}

function handOn() {
  burst.value = undefined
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
  burst.value = undefined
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

// The row and the light around it; shaken as one when a tier lands.
.ladder__stage {
  position: relative;
  display: grid;
}

// ── A new tier ───────────────────────────────────────────────────────────────

.ladder__burst {
  position: absolute;
  inset: 0;
  z-index: 6;
  pointer-events: none;
}

// The frame lighting up and the light running off it outwards.
.ladder__ring {
  --grow: 14px;
  position: absolute;
  inset: 0;
  border: 2px solid color-mix(in srgb, var(--tone) 65%, #fff);
  box-shadow: 0 0 18px 2px var(--tone), inset 0 0 22px -4px var(--tone);
  opacity: 0;
  animation: ladder-ring 0.8s cubic-bezier(0.2, 0.8, 0.3, 1);
}

.ladder__burst--legend .ladder__ring,
.ladder__burst--god .ladder__ring {
  --grow: 26px;
  border-width: 3px;
  border-color: color-mix(in srgb, var(--tone) 45%, #fff);
  box-shadow:
    0 0 34px 6px var(--tone),
    0 0 90px 12px color-mix(in srgb, var(--tone) 45%, transparent),
    inset 0 0 40px var(--tone);
  animation-duration: 1.1s;
}

.ladder__burst--god .ladder__ring { --grow: 40px; animation-duration: 1.4s; }

.ladder__ring--late { animation-delay: 0.18s; }
.ladder__burst--god .ladder__ring--late { animation-delay: 0.28s; }

// A flash of the tier's light over the whole row.
.ladder__flash {
  --flash: 0.55;
  position: absolute;
  inset: -30% -8%;
  background: radial-gradient(
    ellipse 50% 50% at 50% 50%,
    color-mix(in srgb, var(--tone) 50%, #fff) 0%,
    color-mix(in srgb, var(--tone) 40%, transparent) 38%,
    transparent 70%
  );
  opacity: 0;
  animation: ladder-flash 1s ease-out;
}

.ladder__burst--god .ladder__flash {
  --flash: 0.85;
  inset: -60% -15%;
  animation-duration: 1.5s;
}

// ── Up at Legend and God ─────────────────────────────────────────────────────

// The frame glows on in the tier's colour, breathing.
.ladder__crown {
  position: absolute;
  inset: -1px;
  z-index: 6;
  border: 1px solid var(--tone);
  box-shadow: 0 0 24px -2px var(--tone), inset 0 0 24px -8px var(--tone);
  pointer-events: none;
  animation: ladder-crown-in 0.8s ease-out, ladder-crown-pulse 1.8s ease-in-out 0.8s infinite;

  // God: two lights running round the frame.
  &.tone--god::before {
    content: '';
    position: absolute;
    inset: -2px;
    padding: 3px;
    background: conic-gradient(
      from var(--ladder-turn),
      transparent 0turn, color-mix(in srgb, var(--tone) 70%, transparent) 0.12turn, #fff 0.17turn, var(--tone) 0.21turn, transparent 0.32turn,
      transparent 0.5turn, color-mix(in srgb, var(--tone) 70%, transparent) 0.62turn, #fff 0.67turn, var(--tone) 0.71turn, transparent 0.82turn
    );
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
    filter: drop-shadow(0 0 6px var(--tone));
    animation: ladder-turn 2.6s linear infinite;
  }
}

// God: slow rays of pale gold turning behind the row.
.ladder__rays {
  position: absolute;
  inset: -55% -14%;
  z-index: -1;
  background: repeating-conic-gradient(
    from var(--ladder-turn),
    rgba($tier-god-color, 0.22) 0deg 3deg,
    transparent 3deg 15deg
  );
  mask-image: radial-gradient(ellipse 50% 50% at 50% 50%, #000 25%, transparent 72%);
  pointer-events: none;
  animation: ladder-rays-in 1.2s ease-out, ladder-turn 40s linear infinite;
}

@property --ladder-turn {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes ladder-ring {
  0% {
    inset: 0;
    opacity: 1;
  }

  100% {
    inset: calc(var(--grow) * -1);
    opacity: 0;
  }
}

@keyframes ladder-flash {
  12% { opacity: var(--flash); }
  100% { opacity: 0; }
}

@keyframes ladder-crown-in {
  from {
    opacity: 0;
    box-shadow: 0 0 80px 20px var(--tone), inset 0 0 60px var(--tone);
  }
}

@keyframes ladder-crown-pulse {
  50% { box-shadow: 0 0 46px 4px var(--tone), inset 0 0 34px -6px var(--tone); }
}

@keyframes ladder-turn {
  to { --ladder-turn: 360deg; }
}

@keyframes ladder-rays-in {
  from {
    opacity: 0;
    transform: scale(0.6);
  }
}

// Handing on the spotlight: the old one sinks back, the next steps forward.
.ladder-swap-enter-active,
.ladder-swap-leave-active {
  transition: opacity 0.3s ease, transform 0.3s cubic-bezier(0.2, 0.8, 0.3, 1), filter 0.3s ease;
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

    // The top two glow while they are held.
    &.is-now.tone--legend,
    &.is-now.tone--god {
      box-shadow: 0 0 20px -2px var(--tone), inset 0 0 14px -4px var(--tone);
    }

    // Just reached: the tier jumps out of the strip.
    &.is-new {
      position: relative;
      z-index: 1;
      animation: ladder-tier-pop 0.7s cubic-bezier(0.2, 0.8, 0.3, 1.3);
    }

    &.is-new.tone--legend,
    &.is-new.tone--god {
      animation-duration: 1s;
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

@keyframes ladder-tier-pop {
  30% {
    transform: scale(1.2);
    box-shadow: 0 0 28px 4px var(--tone);
    filter: brightness(1.8);
  }
}

@media (min-width: $breakpoint-lg) {
  .ladder :deep(.row) {
    height: min(19rem, 36dvh);
  }
}

// ── The giants ───────────────────────────────────────────────────────────────

.colossi {
  position: absolute;
  inset: 0;
  // Faded out before every edge of the screen: the giants' own ovals reach past the top and
  // the outer two past the sides, which would leave a cut under the menu and at the screen's edge.
  mask-image:
    linear-gradient(180deg, transparent, #000 24%, #000 80%, transparent),
    linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent);
  mask-composite: intersect;

  // Dark through the middle, where the text and the row stand, and fading into the page below.
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse 38% 55% at 50% 55%, rgba(5, 4, 4, 0.85), transparent 100%),
      linear-gradient(180deg, rgba(5, 4, 4, 0.35), transparent 30%, transparent 55%, rgba(5, 4, 4, 0.95) 92%);
  }
}

.colossi__giant {
  position: absolute;
  top: 0;
  height: 100%;
  background: no-repeat;
  background-size: cover;
  // One mood for four paintings: dimmed, warmed towards the league's ember red.
  filter: blur(1.2px) sepia(0.35) saturate(0.85) brightness(0.5) contrast(1.15);
  // A soft silhouette, so neighbours run into each other.
  mask-image: radial-gradient(ellipse 50% 62% at 50% 38%, #000 30%, transparent 78%);
  transform-origin: 50% 100%;
  transition: filter 1.4s ease;
  animation: colossi-breathe 16s ease-in-out infinite alternate paused;

  .colossi--live & {
    animation-play-state: running;
  }

  &--far-left {
    left: -6vw;
    width: 40vw;
  }

  &--far-right {
    right: -6vw;
    width: 40vw;
    animation-delay: -7s;
  }

  // Further back: smaller, dimmer, a little higher.
  &--left,
  &--right {
    top: -6%;
    width: 30vw;
    height: 88%;
    filter: blur(2px) sepia(0.4) saturate(0.7) brightness(0.38) contrast(1.1);
    animation-duration: 20s;
  }

  &--left {
    left: 16vw;
    animation-delay: -4s;
  }

  &--right {
    right: 16vw;
    animation-delay: -11s;
  }

  &--far-left,
  &--far-right {
    z-index: 1;
  }
}

// A glow rising from below when the next commander steps up, as if the giants stir.
.colossi__flare {
  position: absolute;
  inset: 0;
  z-index: 2;
  background:
    radial-gradient(ellipse 30% 45% at 18% 70%, rgba(#f4581c, 0.35), transparent 70%),
    radial-gradient(ellipse 30% 45% at 82% 70%, rgba(#f4581c, 0.35), transparent 70%);
  mix-blend-mode: screen;
  opacity: 0;
  animation: colossi-flare 2.4s ease-out;
}

// Legend and God: the tier's light washing over the giants.
.colossi__flare--burst {
  z-index: 3;
  background:
    radial-gradient(ellipse 34% 40% at 50% 45%, color-mix(in srgb, var(--tone) 40%, transparent), transparent 75%),
    radial-gradient(ellipse 28% 50% at 16% 50%, color-mix(in srgb, var(--tone) 30%, transparent), transparent 70%),
    radial-gradient(ellipse 28% 50% at 84% 50%, color-mix(in srgb, var(--tone) 30%, transparent), transparent 70%);
  animation-duration: 2s;
}

.colossi__flare--god { animation-duration: 3s; }

// At the top the giants wake: brighter, nearer their own colours.
.colossi--legend .colossi__giant { filter: blur(1.2px) sepia(0.25) saturate(1) brightness(0.62) contrast(1.15); }
.colossi--god .colossi__giant { filter: blur(1px) sepia(0.15) saturate(1.05) brightness(0.75) contrast(1.15); }

@keyframes colossi-breathe {
  from { transform: scale(1) translateY(0); }
  to { transform: scale(1.05) translateY(-1.5%); }
}

@keyframes colossi-flare {
  25% { opacity: 1; }
  100% { opacity: 0; }
}

// Phones: no room for the giants; the tier strip as icons only.
@media (max-width: #{$breakpoint-lg - 1px}) {
  .colossi {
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

@media (prefers-reduced-motion: reduce) {
  .colossi__giant,
  .colossi__flare,
  .ladder__crown,
  .ladder__crown::before,
  .ladder__rays,
  .ladder__tiers li.is-new {
    animation: none;
  }

  .ladder-swap-enter-active,
  .ladder-swap-leave-active {
    transition: none;
  }
}
</style>
