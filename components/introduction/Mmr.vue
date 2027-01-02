<template>
  <IntroductionChapter
    eyebrow="Commander-MMR"
    title="Jede Platzierung zählt"
    lead="Die MMR deines Commander beeinflusst das Ergebnis erheblich. Mit Underdogs die Liga von hinten aufzurollen, kann sich richtig lohnen!"
  >
    <div class="mmr">
      <fieldset class="mmr__choice">
        <legend>Wie stark ist der Tisch?</legend>
        <button v-for="(pod, key) in PODS" :key="key" type="button" :aria-pressed="strength === key" @click="pickStrength(key)">{{ pod.label }}</button>
      </fieldset>
      <fieldset class="mmr__choice">
        <legend>Dein Platz</legend>
        <button v-for="place in 4" :key="place" type="button" :aria-pressed="placement === place" @click="pickPlace(place)">{{ place }}.</button>
      </fieldset>

      <TransitionGroup tag="ol" name="mmr-row" class="mmr__pod">
        <li v-for="row in rows" :key="row.id" class="mmr__row" :class="{ 'mmr__row--you': row.id === 'you' }">
          <span class="mmr__place">{{ row.placement }}.</span>
          <span class="mmr__name">{{ row.name }}</span>
          <span class="mmr__delta" :class="row.delta > 0 ? 'is-up' : 'is-down'">{{ signed(row.delta) }}</span>
          <span class="mmr__value"><IconsTierIcon :tier="row.tier" :size="20" />{{ germanNumber(row.newMMR, 0) }}</span>
        </li>
      </TransitionGroup>
    </div>
    <!-- The table as an arcane ring: four seats, turning slowly; each result sends a pulse through it,
         green when your commander gains, red when it loses. -->
    <template #backdrop>
      <div class="arena" :class="{ 'arena--live': active }">
        <svg class="arena__ring arena__ring--outer" viewBox="0 0 400 400" aria-hidden="true">
          <circle cx="200" cy="200" r="194" />
          <circle cx="200" cy="200" r="182" class="arena__ticks" />
        </svg>
        <svg class="arena__ring arena__ring--inner" viewBox="0 0 400 400" aria-hidden="true">
          <circle cx="200" cy="200" r="150" class="arena__dashes" />
          <circle cx="200" cy="200" r="96" />
          <path v-for="seat in 4" :key="seat" :d="spoke(seat)" class="arena__spoke" />
        </svg>
        <svg class="arena__ring arena__ring--seats" viewBox="0 0 400 400" aria-hidden="true">
          <circle
            v-for="seat in 4"
            :key="seat"
            :cx="seatAt(seat).x"
            :cy="seatAt(seat).y"
            r="9"
            class="arena__seat"
            :class="{ 'is-you': seat === placement, 'is-up': you.delta > 0 }"
          />
        </svg>
        <span :key="pulse" class="arena__pulse" :class="you.delta > 0 ? 'is-up' : 'is-down'" />
      </div>
    </template>
    <template #notes>
      <ul>
        <li><strong>Wähle deinen Champion mit Bedacht.</strong> Gegen schwache Herausforderer zu verlieren, kostet richig!</li>
        <li><strong>Die Peak-MMR zählt.</strong> Der Grind ist real. Kämpf dich vor in ungeahnte Höhen!</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { calculateCommanderMMRChanges, getCommanderTierFromMMR, getInitialCommanderMMR } from '~/composables/useCommanderMMR'
import { germanNumber, signed } from '~/utils/introduction'

defineEmits<{ next: [], starter: [value: unknown] }>()

const start = getInitialCommanderMMR()
const PODS = {
  weaker: { label: 'Schwächer', gap: -250 },
  equal: { label: 'Gleich', gap: 0 },
  stronger: { label: 'Stärker', gap: 350 },
}
const strength = ref<keyof typeof PODS>('equal')
const placement = ref(1)

// Until the visitor picks something, the calculator plays itself: every place, then the next table.
const props = defineProps<{ active?: boolean, starter?: unknown }>()
const touched = ref(false)
let demo: ReturnType<typeof setInterval> | undefined
function pickStrength(key: keyof typeof PODS) {
  touched.value = true
  clearInterval(demo)
  strength.value = key
}
function pickPlace(place: number) {
  touched.value = true
  clearInterval(demo)
  placement.value = place
}
function demoStep() {
  if (placement.value < 4) {
    placement.value++
    return
  }
  placement.value = 1
  const keys = Object.keys(PODS) as (keyof typeof PODS)[]
  strength.value = keys[(keys.indexOf(strength.value) + 1) % keys.length]!
}
onMounted(() => {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  watch(() => props.active, (active) => {
    clearInterval(demo)
    if (active && !touched.value && !calm) demo = setInterval(demoStep, 2600)
  }, { immediate: true })
})
onBeforeUnmount(() => clearInterval(demo))

// The ring: four seats on the diagonals, place 1 at the top left, clockwise.
function seatAt(seat: number) {
  const angle = (-135 + (seat - 1) * 90) * (Math.PI / 180)
  return { x: 200 + Math.cos(angle) * 150, y: 200 + Math.sin(angle) * 150 }
}
function spoke(seat: number) {
  const angle = (-135 + (seat - 1) * 90) * (Math.PI / 180)
  const from = { x: 200 + Math.cos(angle) * 96, y: 200 + Math.sin(angle) * 96 }
  const to = seatAt(seat)
  return `M${from.x.toFixed(1)},${from.y.toFixed(1)} L${to.x.toFixed(1)},${to.y.toFixed(1)}`
}

// The league's own calculation, on a made-up pod.
const rows = computed(() => {
  const others = [1, 2, 3, 4].filter(place => place !== placement.value)
  const pod = [
    { commanderId: 'you', currentMMR: start, placement: placement.value },
    ...others.map((place, position) => ({ commanderId: `rival-${position}`, currentMMR: start + PODS[strength.value].gap, placement: place })),
  ]
  return calculateCommanderMMRChanges(pod).map(change => ({
    ...change,
    id: change.commanderId,
    name: change.commanderId === 'you' ? 'Dein Commander' : `Commander ${'ABC'[Number(change.commanderId.slice(-1))]}`,
    tier: getCommanderTierFromMMR(change.newMMR),
  }))
})
const you = computed(() => rows.value.find(row => row.id === 'you')!)
// Each new result: one more pulse through the ring.
const pulse = ref(0)
watch([strength, placement], () => pulse.value++)
</script>

<style lang="scss" scoped>
.mmr {
  display: grid;
  gap: $spacing-3;

  &__choice {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    border: 0;

    legend {
      margin-bottom: 4px;
      @include ui-label(0.64rem);
      color: $color-text-muted;
    }

    button {
      flex: 1;
      min-height: 42px;
      border: 1px solid rgba($color-accent, 0.25);
      background: rgba(10, 9, 8, 0.8);
      color: $color-text;
      font-family: $font-family-ui;
      font-weight: $font-weight-medium;
      cursor: pointer;
      transition: background $transition-base, color $transition-base;

      &[aria-pressed='true'] {
        border-color: $color-accent-light;
        background: $color-accent;
        color: $color-text-inverse;
      }
    }
  }

  &__pod {
    display: grid;
    padding: 0;
    list-style: none;
    background: rgba(10, 9, 8, 0.8);
  }

  &__row {
    display: grid;
    grid-template-columns: 1.6rem minmax(0, 1fr) auto 5.4rem;
    align-items: center;
    gap: $spacing-2;
    padding: 7px $spacing-3;
    border-bottom: 1px solid $border-color;
    color: $color-text-muted;
    font-variant-numeric: tabular-nums;

    &--you {
      background: linear-gradient(90deg, rgba($color-primary, 0.5), rgba($color-primary-dark, 0.25));
      color: $color-text;
      font-weight: $font-weight-semibold;
    }
  }

  &__place {
    color: $color-accent;
  }

  &__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__delta {
    &.is-up { color: $color-mmr; }
    &.is-down { color: $color-alert; }
  }

  &__value {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
  }
}

.mmr-row-move {
  transition: transform 380ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

// ── The arena behind ─────────────────────────────────────────────────────────

.arena {
  --mmr: #{$color-mmr};

  position: absolute;
  inset: 0;
  // Behind the calculator on wide screens, behind everything on phones.
  --x: 50%;
  --size: min(120vw, 80dvh);
  // A mood behind the calculator, not a figure of its own: faint, and fading out towards its rim.
  mask-image: radial-gradient(circle calc(var(--size) * 0.62) at var(--x) 50%, #000 45%, transparent 100%);
}

.arena__ring {
  position: absolute;
  top: 50%;
  left: var(--x);
  width: var(--size);
  height: var(--size);
  overflow: visible;
  translate: -50% -50%;
  fill: none;
  stroke: var(--mmr);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
  opacity: 0.1;
  animation: arena-turn 90s linear infinite paused;

  .arena--live & {
    animation-play-state: running;
  }

  &--inner {
    opacity: 0.13;
    animation-duration: 140s;
    animation-direction: reverse;
  }

  &--seats {
    opacity: 0.6;
    animation: none;
  }
}

.arena__ticks {
  stroke-width: 8;
  stroke-dasharray: 1 10.4;
}

.arena__dashes {
  stroke-dasharray: 18 10;
}

.arena__spoke {
  stroke-dasharray: 3 5;
}

.arena__seat {
  fill: rgba(5, 4, 4, 0.9);
  stroke: rgba($color-mmr, 0.22);
  stroke-width: 1.5;
  transition: fill 0.4s ease, stroke 0.4s ease, filter 0.4s ease;

  &.is-you {
    fill: rgba($color-alert, 0.55);
    stroke: rgba(#fff, 0.45);
    filter: drop-shadow(0 0 6px rgba($color-alert, 0.6));

    &.is-up {
      fill: rgba($color-mmr, 0.55);
      filter: drop-shadow(0 0 6px rgba($color-mmr, 0.6));
    }
  }
}

// One ring of light running outward from the middle.
.arena__pulse {
  position: absolute;
  top: 50%;
  left: var(--x);
  width: calc(var(--size) * 0.5);
  aspect-ratio: 1;
  border: 1px solid currentColor;
  border-radius: 50%;
  color: $color-mmr;
  box-shadow: 0 0 1.5rem currentColor, inset 0 0 1.5rem currentColor;
  opacity: 0;
  translate: -50% -50%;
  pointer-events: none;
  animation: arena-pulse 1.6s ease-out;

  &.is-down {
    color: $color-alert;
  }
}

@keyframes arena-turn {
  to { rotate: 360deg; }
}

@keyframes arena-pulse {
  from {
    opacity: 0.28;
    transform: scale(0.3);
  }

  to {
    opacity: 0;
    transform: scale(2.1);
  }
}

@media (min-width: $breakpoint-lg) {
  .arena {
    --x: 64%;
    --size: min(96dvh, 56vw);
  }
}

@media (prefers-reduced-motion: reduce) {
  .arena__ring,
  .arena__pulse {
    animation: none;
  }

  .mmr-row-move { transition: none; }
}
</style>
