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

// Like the running time it stands in for: m:ss, or h:mm:ss past an hour.
function format(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  const hours = Math.floor(seconds / 3600)
  const mmss = `${Math.floor(seconds / 60) % 60}:${String(seconds % 60).padStart(2, '0')}`
  return hours ? `${hours}:${mmss.padStart(5, '0')}` : mmss
}
const shown = computed(() => format(elapsed.value))
const limitText = computed(() => format(limitMs.value))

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

</script>

<!-- The turn's running time with the limit behind it ("1:40 / 2:00"), amber near the limit and
     red past it. Past it the others get a Nudge under it. -->
<template>
  <div class="clock" :class="{ 'clock--warn': warn, 'clock--over': over }">
    <span class="clock__line" role="timer" :title="`Turn timer: ${minutes} min per turn`">
      <strong class="clock__time">{{ shown }}</strong>
      <span class="clock__limit">/ {{ limitText }}</span>
    </span>
    <button
      v-if="nudgeable" type="button" class="clock__nudge"
      :disabled="cooling" :title="`Remind ${displayName(playerName)} it is their move`" @click="nudge"
    >{{ cooling ? `⏳ Nudged · ${cooldownLeft}s` : '⏳ Nudge' }}</button>
  </div>
</template>

<style lang="scss" scoped>
.clock {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;

  &__line {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
  }

  &__time {
    font-family: $font-family-ui;
    font-size: 1.5rem;
    font-weight: $font-weight-bold;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.04em;
    line-height: 1.1;
    color: $color-text;
    transition: color 0.3s ease;
  }

  &__limit {
    font-family: $font-family-ui;
    font-size: 0.85rem;
    font-weight: $font-weight-semibold;
    font-variant-numeric: tabular-nums;
    color: $color-text-muted;
  }

  &--warn .clock__time { color: $color-accent-light; }

  &--over {
    .clock__time {
      color: $color-danger;
      animation: clock-pulse 2s ease-in-out infinite;
    }

    .clock__limit { color: rgba($color-danger, 0.75); }
  }

  &__nudge {
    @include ui-label(0.62rem);
    padding: 4px 10px;
    border: 1px solid rgba($color-danger, 0.7);
    background: linear-gradient(180deg, #17140f, #0b0a08);
    color: $color-text;
    text-shadow: none;
    cursor: var(--cursor-pointer, pointer);
    // The turn dock lets the pointer through everywhere but its buttons.
    pointer-events: auto;

    &:hover:not(:disabled) {
      background: rgba($color-danger, 0.12);
      border-color: $color-danger;
    }

    &:disabled {
      opacity: 0.55;
      cursor: var(--cursor-disabled, not-allowed);
    }
  }
}

@keyframes clock-pulse {
  0%, 100% { text-shadow: 0 0 6px #000, 0 1px 3px #000; }
  50% { text-shadow: 0 0 10px rgba($color-danger, 0.8), 0 1px 3px #000; }
}

@media (prefers-reduced-motion: reduce) {
  .clock--over .clock__time { animation: none; }
}
</style>
