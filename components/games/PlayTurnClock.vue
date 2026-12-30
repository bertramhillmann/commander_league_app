<script setup lang="ts">
const { displayName } = usePlayerNames()

const props = defineProps<{
  // The table's soft limit per turn, in minutes.
  minutes: number
  // How long the turn had run as of the latest table message.
  elapsedMs: number
  // Together these identify the turn: a new one starts the clock over.
  turnKey: string
  turnNumber: number
  yours: boolean
  canNudge: boolean
  playerName: string
}>()
const emit = defineEmits<{ nudge: [], timeUp: [] }>()

// Message latency makes the server's number jitter: only a bigger gap moves the local clock.
const REBASE_GAP_MS = 1500
const NUDGE_COOLDOWN_MS = 30_000

const now = ref(Date.now())
let startedAt = Date.now() - props.elapsedMs
let turnId = `${props.turnKey}:${props.turnNumber}`
let timeUpFor = ''
let timer: ReturnType<typeof setInterval> | undefined

const limitMs = computed(() => props.minutes * 60_000)
const elapsed = computed(() => Math.max(0, now.value - startedAt))
const ratio = computed(() => (limitMs.value ? elapsed.value / limitMs.value : 0))
const over = computed(() => ratio.value >= 1)
const warn = computed(() => !over.value && ratio.value >= 0.8)

function format(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
const shown = computed(() => over.value ? `+${format(elapsed.value - limitMs.value)}` : format(elapsed.value))
const limitText = computed(() => format(limitMs.value))

// The ring is a stroke on a circle of radius 9 (circumference ~56.5).
const RING = 2 * Math.PI * 9
const dash = computed(() => `${Math.min(1, ratio.value) * RING} ${RING}`)

function tick() {
  now.value = Date.now()
  // Only a crossing seen while ticking counts, so a turn already over on arrival stays quiet.
  if (over.value && timeUpFor !== turnId) {
    timeUpFor = turnId
    emit('timeUp')
  }
}

watch(() => [props.turnKey, props.turnNumber, props.elapsedMs] as const, () => {
  const id = `${props.turnKey}:${props.turnNumber}`
  const base = Date.now() - props.elapsedMs
  if (id !== turnId) {
    turnId = id
    startedAt = base
    // A turn that is already past the limit when it is first seen does not fire.
    timeUpFor = props.elapsedMs >= limitMs.value ? id : ''
  } else if (Math.abs(base - startedAt) > REBASE_GAP_MS) {
    startedAt = base
    if (props.elapsedMs >= limitMs.value) timeUpFor = id
  }
  now.value = Date.now()
})

onMounted(() => {
  // Over the limit on first render: no timeUp for this turn.
  if (elapsed.value >= limitMs.value) timeUpFor = turnId
  timer = setInterval(tick, 250)
})
onBeforeUnmount(() => clearInterval(timer))

// After a nudge the button rests for a while, so one slow player is not pestered.
const nudgedAt = ref(0)
const cooling = computed(() => now.value - nudgedAt.value < NUDGE_COOLDOWN_MS)
const cooldownLeft = computed(() => Math.max(1, Math.ceil((NUDGE_COOLDOWN_MS - (now.value - nudgedAt.value)) / 1000)))
watch(() => props.turnNumber, () => { nudgedAt.value = 0 })

const nudgeable = computed(() => over.value && props.canNudge && !props.yours)
function nudge() {
  if (!nudgeable.value || cooling.value) return
  nudgedAt.value = Date.now()
  now.value = nudgedAt.value
  emit('nudge')
}

const label = computed(() => props.yours ? 'Your time' : 'Turn timer')
</script>

<template>
  <button
    v-if="nudgeable" type="button" class="clock clock--over clock--nudge" :class="{ 'clock--yours': yours }"
    :disabled="cooling" :title="`Remind ${displayName(playerName)} it is their move`" @click="nudge"
  >
    <span class="clock__eyebrow">{{ cooling ? `Sent · ${cooldownLeft}s` : 'Over time' }}</span>
    <strong>{{ cooling ? '⏳ Nudged' : '⏳ Nudge' }}</strong>
    <span class="clock__time">{{ shown }}</span>
  </button>
  <div
    v-else class="clock" :class="{ 'clock--warn': warn, 'clock--over': over, 'clock--yours': yours }"
    role="timer" :title="`Turn timer: ${minutes} min per turn`"
  >
    <svg class="clock__ring" viewBox="0 0 24 24" aria-hidden="true">
      <circle class="clock__track" cx="12" cy="12" r="9" />
      <circle class="clock__fill" cx="12" cy="12" r="9" :stroke-dasharray="dash" transform="rotate(-90 12 12)" />
    </svg>
    <span class="clock__eyebrow">{{ label }}</span>
    <strong class="clock__time">{{ shown }}</strong>
    <span class="clock__limit">/ {{ limitText }}</span>
  </div>
</template>

<style lang="scss" scoped>
.clock {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 10px 2px 6px;
  border: 1px solid rgba($color-accent, 0.25);
  background: linear-gradient(180deg, #17140f, #0b0a08);
  color: $color-text;
  font: inherit;

  &__ring {
    flex: none;
    width: 22px;
    height: 22px;
  }

  &__track,
  &__fill {
    fill: none;
    stroke-width: 2.5;
  }

  &__track { stroke: rgba($color-accent, 0.18); }

  &__fill {
    stroke: $color-accent;
    stroke-linecap: round;
    transition: stroke-dasharray 0.25s linear;
  }

  &__eyebrow {
    @include ui-label(0.58rem);
    color: $color-text-muted;
  }

  &__time {
    font-family: $font-family-ui;
    font-size: 0.9rem;
    font-weight: $font-weight-bold;
    font-variant-numeric: tabular-nums;
  }

  &__limit {
    color: $color-text-muted;
    font-size: 0.7rem;
    font-variant-numeric: tabular-nums;
  }

  &--yours {
    border-color: rgba($color-accent, 0.6);

    .clock__eyebrow { color: $color-accent-light; }
  }

  &--warn {
    border-color: rgba($color-accent, 0.8);

    .clock__fill { stroke: $color-accent-light; }
    .clock__time { color: $color-accent-light; }
  }

  &--over {
    border-color: rgba($color-danger, 0.7);
    animation: clock-pulse 2s ease-in-out infinite;

    .clock__fill { stroke: $color-danger; }
    .clock__time { color: $color-danger; }
  }

  &--nudge {
    padding: 2px 10px;
    cursor: var(--cursor-pointer, pointer);

    strong {
      @include ui-label(0.62rem);
      color: $color-text;
    }

    &:hover:not(:disabled) {
      background: rgba($color-danger, 0.12);
      border-color: $color-danger;
    }

    &:disabled {
      opacity: 0.55;
      cursor: var(--cursor-disabled, not-allowed);
      animation: none;
    }
  }
}

@keyframes clock-pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba($color-danger, 0); }
  50% { box-shadow: 0 0 10px -2px rgba($color-danger, 0.7); }
}

@media (prefers-reduced-motion: reduce) {
  .clock,
  .clock--over { animation: none; }

  .clock__fill { transition: none; }
}
</style>
