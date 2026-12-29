<template>
  <IntroductionChapter
    layout="flip"
    eyebrow="Karten scannen"
    title="Vom Booster direkt in deinen Pool"
    lead="Booster auf, Karten vor die Handykamera, fertig. Die App erkennt jede Karte und legt sie in deinen digitalen Pool. Erst was dort liegt, kannst du spielen und traden."
  >
    <!-- The app's scanner, played back: card after card is held up, read, and counted. -->
    <div class="scan" role="img" aria-label="Der Kartenscanner der Liga-App erkennt eine Karte nach der anderen und zählt sie zum Booster.">
      <div class="scan__phone" aria-hidden="true">
        <div class="scan__screen">
          <div class="scan__camera">
            <div class="scan__guide" :class="`scan__guide--${phase}`">
              <span class="scan__band scan__band--title" />
              <span class="scan__band scan__band--collector" />
              <img
                v-if="current"
                :key="`${round}-${step}`"
                :src="current.card"
                alt=""
                class="scan__card"
                :class="`scan__card--${phase}`"
                draggable="false"
              />
            </div>
          </div>

          <header class="scan__bar">
            <span class="scan__modes"><span class="scan__mode scan__mode--on">One by one</span><span class="scan__mode">Sweep</span></span>
            <span class="scan__close">✕</span>
          </header>

          <footer class="scan__panel">
            <p class="scan__status" :class="{ 'scan__status--hit': phase === 'hit' }">{{ status }}</p>
            <div class="scan__booster" :class="{ 'scan__booster--done': scanned === target }">
              <small>Booster 1 of 36</small>
              <strong>{{ scanned }} / {{ target }} cards scanned</strong>
            </div>
            <div v-if="last" class="scan__last" :class="{ 'scan__last--new': phase === 'hit' }">
              <img :src="last.card" alt="" />
              <span><strong>{{ last.name }}</strong><small>Bloomburrow</small></span>
              <span class="scan__plus">+1</span>
            </div>
          </footer>
        </div>
      </div>
    </div>
    <template #notes>
      <ul>
        <li><strong>Ganzer Booster auf einmal.</strong> Karten einzeln hochhalten oder ausbreiten und mit der Kamera drüberstreichen.</li>
        <li><strong>Zählt mit.</strong> Die App weiß, wie viele Karten in einen Booster gehören, und sagt dir, wenn eine fehlt.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { DEMO_BOOSTER } from '~/utils/introductionDemo'

const props = defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

type Phase = 'enter' | 'reading' | 'hit' | 'leave' | 'idle'

/** A Play Booster holds 14 cards; the demo starts a few in, so the count moves. */
const target = 14
const START = 8

const step = ref(0)
const round = ref(0)
const phase = ref<Phase>('idle')
const scanned = ref(START)
const last = ref<typeof DEMO_BOOSTER[number] | null>(null)
const current = computed(() => DEMO_BOOSTER[step.value % DEMO_BOOSTER.length])

const status = computed(() => {
  if (phase.value === 'reading') return 'Reading…'
  if (phase.value === 'hit' || phase.value === 'leave') return `Added ${current.value?.name}`
  return 'Hold a card inside the frame'
})

// One card: in, read, counted, out. Then the next; after the booster a short rest.
const timers: Array<ReturnType<typeof setTimeout>> = []
function later(ms: number, run: () => void) {
  timers.push(setTimeout(run, ms))
}
function stop() {
  timers.splice(0).forEach(clearTimeout)
}

function card() {
  phase.value = 'enter'
  later(750, () => (phase.value = 'reading'))
  later(1450, () => {
    phase.value = 'hit'
    scanned.value++
    last.value = current.value ?? null
  })
  later(2150, () => (phase.value = 'leave'))
  later(2650, () => {
    if (scanned.value >= target) {
      phase.value = 'idle'
      later(1600, () => {
        scanned.value = START
        last.value = null
        round.value++
        step.value = 0
        card()
      })
      return
    }
    step.value++
    card()
  })
}

let calm = false
onMounted(() => {
  calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // Still: one card, read and counted.
  if (calm) {
    phase.value = 'hit'
    last.value = current.value ?? null
  }
  watch(() => props.active, (active) => {
    stop()
    if (active && !calm) card()
  }, { immediate: true })
})
onBeforeUnmount(stop)
</script>

<style lang="scss" scoped>
.scan {
  display: grid;
  justify-items: center;
}

// A phone, upright: as tall as the screen allows.
.scan__phone {
  --phone-height: min(44dvh, 34rem);

  height: var(--phone-height);
  aspect-ratio: 9 / 18;
  padding: calc(var(--phone-height) * 0.018);
  border: 1px solid rgba($color-accent, 0.35);
  border-radius: calc(var(--phone-height) * 0.06);
  background: linear-gradient(160deg, #1b1714, #070606 60%);
  box-shadow: 0 1.5rem 3.5rem -1rem #000, 0 0 3rem -1rem rgba($color-primary-light, 0.35);
  // The screen's lettering scales with the phone.
  container-type: inline-size;
}

.scan__screen {
  position: relative;
  height: 100%;
  overflow: hidden;
  border-radius: calc(var(--phone-height) * 0.045);
  background: #000;
  font-size: 4.2cqi;
}

// The camera's view: a card table, out of focus.
.scan__camera {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding-bottom: 30%;
  background:
    radial-gradient(70% 50% at 40% 40%, rgba(90, 60, 30, 0.55), transparent 70%),
    repeating-linear-gradient(100deg, #2a1d12 0 6%, #24180f 6% 11%, #2e2014 11% 15%),
    #1c140c;
}

// The frame to hold the card in, everything around it dimmed (as the app's).
.scan__guide {
  position: relative;
  width: 66%;
  aspect-ratio: 63 / 88;
  border: 2px solid rgba($color-accent, 0.85);
  border-radius: 4.5% / 3.2%;
  box-shadow: 0 0 0 100vmax rgba(0, 0, 0, 0.5);
  transition: border-color 0.2s ease, box-shadow 0.2s ease;

  &--reading {
    border-color: $color-accent-light;

    .scan__band {
      border-color: $color-accent-light;
      background: rgba($color-accent, 0.18);
      animation: scan-read 0.7s ease-in-out infinite alternate;
    }
  }

  &--hit {
    border-color: $color-secondary;
    box-shadow: 0 0 0 100vmax rgba(0, 0, 0, 0.5), 0 0 2.2em rgba($color-secondary, 0.6);
  }
}

// Where the app reads the card's name and its collector line.
.scan__band {
  position: absolute;
  z-index: 2;
  left: 5%;
  right: 5%;
  border: 1px dashed rgba($color-accent, 0.6);
  border-radius: 3px;
  transition: background 0.2s ease, border-color 0.2s ease;

  &--title {
    top: 3.5%;
    height: 8%;
  }

  &--collector {
    bottom: 2.5%;
    height: 5%;
    right: 45%;
  }
}

.scan__card {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: 4.5% / 3.2%;
  object-fit: cover;
  box-shadow: 0 0.8em 1.6em rgba(0, 0, 0, 0.7);
  user-select: none;

  &--enter {
    animation: scan-enter 0.75s cubic-bezier(0.2, 0.8, 0.3, 1) both;
  }

  // Held by hand: never quite still.
  &--reading,
  &--hit {
    animation: scan-hold 1.2s ease-in-out infinite alternate;
  }

  &--leave {
    animation: scan-leave 0.5s cubic-bezier(0.5, 0, 0.8, 0.4) both;
  }

  &--idle {
    opacity: 0;
  }
}

.scan__bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5% 5% 4%;
  background: linear-gradient(180deg, rgba(6, 5, 5, 0.85), transparent);
}

.scan__modes {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid rgba($color-accent, 0.35);
  background: rgba(6, 5, 5, 0.78);
}

.scan__mode {
  padding: 0.5em 0.8em;
  color: $color-text-muted;
  font-family: $font-family-ui;
  font-size: 0.78em;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.12em;
  text-transform: uppercase;

  &--on {
    background: linear-gradient(180deg, #7a0b0b, #4a0606);
    color: $color-accent;
  }
}

.scan__close {
  display: grid;
  place-items: center;
  width: 2.2em;
  height: 2.2em;
  border: 1px solid rgba($color-accent, 0.35);
  border-radius: 50%;
  background: rgba(6, 5, 5, 0.78);
  color: $color-text-muted;
}

.scan__panel {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: grid;
  gap: 0.55em;
  padding: 12% 5% 6%;
  background: linear-gradient(0deg, rgba(6, 5, 5, 0.95) 65%, transparent);
}

.scan__status {
  font-size: 0.95em;
  text-align: center;
  transition: color 0.2s ease;

  &--hit {
    color: $color-secondary;
  }
}

.scan__booster {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 0.6em;
  padding: 0.45em 0.7em;
  border: 1px solid rgba($color-accent, 0.45);
  background: rgba(3, 3, 3, 0.8);

  small {
    color: $color-text-muted;
    font-size: 0.8em;
  }

  strong {
    font-family: $font-family-ui;
    font-size: 0.92em;
    font-variant-numeric: tabular-nums;
  }

  &--done {
    border-color: $color-secondary;

    strong {
      color: $color-secondary;
    }
  }
}

.scan__last {
  display: flex;
  align-items: center;
  gap: 0.6em;
  padding: 0.4em;
  border: 1px solid $border-color-strong;
  background: rgba(3, 3, 3, 0.8);
  transition: border-color 0.2s ease;

  &--new {
    border-color: $color-secondary;

    .scan__plus {
      opacity: 1;
      transform: none;
    }
  }

  img {
    width: 2.3em;
    aspect-ratio: 63 / 88;
    border-radius: 2px;
    object-fit: cover;
  }

  > span:not(.scan__plus) {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  strong {
    overflow: hidden;
    font-size: 0.92em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: $color-text-muted;
    font-size: 0.78em;
  }
}

.scan__plus {
  padding: 0 0.4em;
  color: $color-secondary;
  font-family: $font-family-display;
  font-weight: $font-weight-semibold;
  opacity: 0;
  transform: translateY(0.4em);
  transition: opacity 0.2s ease, transform 0.2s ease;
}

@media (min-width: $breakpoint-lg) {
  .scan__phone {
    --phone-height: min(64dvh, 36rem);
  }
}

// A phone with the browser's bars showing, or on its side.
@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 700px) {
  .scan__phone {
    --phone-height: 40dvh;
  }
}

@media (max-height: 480px) {
  .scan__phone {
    --phone-height: 62dvh;
  }
}

@keyframes scan-enter {
  from {
    opacity: 0;
    transform: translate(45%, 85%) rotate(16deg) scale(1.08);
  }
  60% {
    opacity: 1;
    transform: translate(-3%, -2%) rotate(-3deg) scale(1.02);
  }
  to {
    transform: translate(0, 0) rotate(-0.5deg);
  }
}

@keyframes scan-hold {
  from { transform: translate(0, 0) rotate(-0.5deg); }
  to { transform: translate(0.8%, -0.6%) rotate(0.4deg); }
}

@keyframes scan-leave {
  to {
    opacity: 0;
    transform: translate(-55%, 75%) rotate(-14deg) scale(0.5);
  }
}

@keyframes scan-read {
  from { opacity: 0.55; }
  to { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .scan__card,
  .scan__band {
    animation: none !important;
  }
}
</style>
