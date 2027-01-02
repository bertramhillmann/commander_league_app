<template>
  <IntroductionChapter
    layout="stack"
    eyebrow="Echte Pappe"
    title="Jede Karte gibt’s auch in Paper"
    lead="Dein Pool ist kein reines Online-Inventar: Jede Karte darin hältst du auch in der Hand. Spielen und traden am Küchentisch ist ausdrücklich erlaubt und erwünscht! Eingetragen wird danach einfach in der App."
  >
    <!-- A kitchen table under a lamp, played back in three acts: a paper game, a paper trade
         across the table, and the game recorded afterwards on a phone. Everything follows from `step`. -->
    <div
      class="paper"
      :class="{ 'paper--still': still, 'paper--reset': step === 0, 'paper--clearing': step === CLEAR }"
      role="img"
      aria-label="Vier Spieler legen am Küchentisch ihre echten Commander aus, würfeln und notieren die Lebenspunkte auf Papier. Zwei von ihnen tauschen Karten über den Tisch. Danach wird die Partie auf dem Handy in der Liga-App eingetragen."
    >
      <div class="paper__room" :class="{ 'is-lit': step > 0, 'is-dim': step >= RECORD }" aria-hidden="true">
        <div class="paper__top">
          <span class="paper__edge" />

          <!-- The pad with the life totals: one of them crossed out once the attack lands. -->
          <div class="paper__pad" :class="{ 'is-shown': step > 0 }">
            <p v-for="(line, index) in life" :key="line.name" :class="{ 'is-hit': index === HIT && step >= ATTACK }">
              <span>{{ line.name }}</span>
              <s>40</s>
              <b>33</b>
            </p>
          </div>

          <div
            v-for="(seat, index) in seats"
            :key="seat.player.name"
            class="paper__card"
            :class="{ 'is-dealt': step > 0, 'is-tapped': index === TAPPED && step >= ATTACK }"
            :style="{ '--x': `${seat.x}cqi`, '--y': `${seat.y}cqi`, '--r': `${seat.r}deg`, '--turn': index }"
          >
            <img :src="seat.commander.card" alt="" draggable="false" />
          </div>

          <div class="paper__die" :class="{ 'is-rolled': step > 0 }"><span>20</span></div>

          <!-- The paper trade: one card each way, sliding past each other. -->
          <div
            v-for="swap in swaps"
            :key="swap.card.name"
            class="paper__card paper__card--swap"
            :class="{ 'is-offered': step >= TRADE, 'is-traded': step >= TRADED }"
            :style="swap.style"
          >
            <img :src="swap.card.card" alt="" draggable="false" />
          </div>
        </div>
        <div class="paper__lamp" />
      </div>

      <Transition name="paper-caption" mode="out-in">
        <p v-if="caption" :key="caption.title" class="paper__caption" aria-hidden="true">
          <span>{{ caption.label }}</span>
          <strong>{{ caption.title }}</strong>
        </p>
      </Transition>

      <!-- Afterwards: the app's "Add paper game", on a phone held over the table. -->
      <div class="paper__phone" :class="{ 'is-shown': step >= RECORD && step < CLEAR }" aria-hidden="true">
        <div class="paper__screen">
          <small>Played on paper</small>
          <strong class="paper__form-title">Add a game</strong>
          <ol class="paper__rows">
            <li v-for="(row, index) in standings" :key="row.player.name" :class="{ 'is-in': step >= RECORD }" :style="{ '--turn': index }">
              <span class="paper__place">{{ index + 1 }}</span>
              <span class="paper__portrait" :style="{ background: row.player.tone }">{{ row.player.name[0] }}</span>
              <span class="paper__who">
                <strong>{{ row.player.name }}</strong>
                <small>{{ row.commander.name.split(',')[0] }}</small>
              </span>
              <span class="paper__delta" :class="{ 'is-shown': step >= SAVED, 'is-loss': row.delta < 0 }">{{ row.delta > 0 ? '+' : '−' }}{{ Math.abs(row.delta) }}</span>
              <img :src="row.commander.art" alt="" draggable="false" />
            </li>
          </ol>
          <span class="paper__save" :class="{ 'is-saved': step >= SAVED }">{{ step >= SAVED ? '✓ Game added' : 'Save game' }}</span>
        </div>
      </div>
    </div>
    <template #notes>
      <ul class="paper-notes">
        <li><strong>Alles existiert in Paper.</strong> Was in deinem Pool liegt, liegt auch in deiner Sammlung. Keine Proxys, kein reines Online-Inventar.</li>
        <li><strong>Paper-Partien zählen genauso.</strong> Unter Games auf „Add paper game“: Pod, Commander und Platzierungen eintragen, und MMR und Rating rechnen mit.</li>
        <li><strong>Paper-Trades? Kurz scannen.</strong> Karte übergeben, mit „Paper Trade Cards“ scannen, Empfänger wählen: fertig.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { DEMO_BOOSTER, DEMO_COMMANDERS, DEMO_PLAYERS } from '~/utils/introductionDemo'

const props = defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

/**
 * How long each step stays, in ms: empty table, cards down, the attack, trade offered,
 * traded, recording, saved, clearing the table.
 */
const STEPS = [500, 3000, 1700, 1100, 1900, 2900, 2600, 700]
const ATTACK = 2
const TRADE = 3
const TRADED = 4
const RECORD = 5
const SAVED = 6
const CLEAR = 7

const step = ref(0)
/** Reduced motion: the game recorded, standing still. */
const still = ref(false)

const [mira, jonas, selin, kaito] = DEMO_PLAYERS as [typeof DEMO_PLAYERS[number], typeof DEMO_PLAYERS[number], typeof DEMO_PLAYERS[number], typeof DEMO_PLAYERS[number]]

/**
 * The four places round the table, in the table top's measures (cqi of the stage, from its
 * middle): each commander faces its player.
 */
const seats = [
  { player: mira, commander: DEMO_COMMANDERS.niv, x: -1, y: 17.5, r: -3 },
  { player: jonas, commander: DEMO_COMMANDERS.gishath, x: -30, y: 0, r: 86 },
  { player: selin, commander: DEMO_COMMANDERS.teysa, x: 2, y: -17.5, r: 182 },
  { player: kaito, commander: DEMO_COMMANDERS.kellan, x: 30, y: -3, r: -93 },
]
/** Jonas taps Gishath and hits Selin for seven. */
const TAPPED = 1
const HIT = 2
const life = seats.map(seat => ({ name: seat.player.name }))

/** Mira's card goes to Selin and Selin's to Mira, each turning to face its new owner. */
const swaps = [
  { card: DEMO_BOOSTER[2]!, from: [-7, 40, 0], at: [-7, 6, -4], to: [-6, -7, 178] },
  { card: DEMO_BOOSTER[0]!, from: [7, -40, 180], at: [7, -6, 184], to: [6, 7, 362] },
].map(({ card, from, at, to }) => ({
  card,
  style: {
    '--from-x': `${from[0]}cqi`, '--from-y': `${from[1]}cqi`, '--from-r': `${from[2]}deg`,
    '--at-x': `${at[0]}cqi`, '--at-y': `${at[1]}cqi`, '--at-r': `${at[2]}deg`,
    '--to-x': `${to[0]}cqi`, '--to-y': `${to[1]}cqi`, '--to-r': `${to[2]}deg`,
  },
}))

/** How the game ended, as it is entered, and what it did to each commander's MMR. */
const standings = [
  { ...seats[2]!, delta: 21 },
  { ...seats[0]!, delta: 7 },
  { ...seats[3]!, delta: -9 },
  { ...seats[1]!, delta: -19 },
]

const caption = computed(() => {
  if (step.value === 0 || step.value === CLEAR) return null
  if (step.value < TRADE) return { label: 'Spieleabend', title: 'Am Küchentisch' }
  if (step.value < RECORD) return { label: 'Paper-Trade', title: 'Über den Tisch getauscht' }
  return { label: 'Danach', title: 'In der App eintragen' }
})

let timer: ReturnType<typeof setTimeout> | undefined

function play(at: number) {
  step.value = at
  timer = setTimeout(() => play((at + 1) % STEPS.length), STEPS[at])
}

onMounted(() => {
  still.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (still.value) {
    step.value = SAVED
    return
  }
  watch(() => props.active, (active) => {
    clearTimeout(timer)
    if (active) play(0)
    else step.value = 0
  }, { immediate: true })
})
onBeforeUnmount(() => clearTimeout(timer))
</script>

<style lang="scss" scoped>
.paper {
  --card: 11cqi;

  position: relative;
  width: min(100%, calc(48dvh * 1.6), 60rem);
  aspect-ratio: 1.6;
  margin: 0 auto;
  container-type: inline-size;
  user-select: none;
}

// ── The room: a dark kitchen, a wooden table in perspective, a lamp above ────
.paper__room {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border: 1px solid rgba($color-accent, 0.22);
  background:
    radial-gradient(60% 70% at 50% 0%, rgba(#f4a75a, 0.08), transparent 70%),
    #0b0806;
  box-shadow: 0 2cqi 5cqi -1cqi #000;
  perspective: 120cqi;
  perspective-origin: 50% 0%;
  filter: brightness(0.35) saturate(0.6);
  transition: filter 0.9s ease;

  &.is-lit {
    filter: none;
    animation: paper-lamp 0.9s steps(1) backwards;
  }

  // The phone comes up: the table steps back.
  &.is-dim {
    filter: brightness(0.45) saturate(0.7) blur(0.25cqi);
  }
}

.paper__top {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 84cqi;
  height: 52cqi;
  margin: -26cqi 0 0 -42cqi;
  border-radius: 1.4cqi;
  // Planks with their seams and their grain, warm in the middle where the lamp shines.
  background:
    radial-gradient(55% 60% at 50% 45%, rgba(#ffc27a, 0.2), transparent 75%),
    repeating-linear-gradient(90deg, transparent 0 14.6cqi, rgba(0, 0, 0, 0.45) 14.6cqi 15cqi),
    repeating-linear-gradient(91deg, rgba(255, 220, 170, 0.05) 0 0.35cqi, transparent 0.35cqi 1.6cqi),
    repeating-linear-gradient(89deg, #6a4328 0 0.9cqi, #5b3820 0.9cqi 2.1cqi, #724a2c 2.1cqi 2.8cqi, #603b22 2.8cqi 4cqi),
    #5a3820;
  box-shadow: inset 0 0 6cqi rgba(0, 0, 0, 0.55);
  transform: translateY(-1cqi) rotateX(44deg);
  transform-style: preserve-3d;
}

// The table's near edge: the planks seen from the front.
.paper__edge {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  height: 2.6cqi;
  border-radius: 0 0 1cqi 1cqi;
  background: linear-gradient(180deg, #3d2513, #22140a);
  transform: rotateX(-90deg);
  transform-origin: top;
}

// A warm cone of light from above, and the dark corners around it.
.paper__lamp {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(45% 55% at 50% 38%, rgba(#ffd9a0, 0.16), transparent 70%),
    radial-gradient(120% 90% at 50% 40%, transparent 55%, rgba(0, 0, 0, 0.7));
  pointer-events: none;
}

// ── Cards on the table ───────────────────────────────────────────────────────
.paper__card {
  position: absolute;
  top: 50%;
  left: 50%;
  width: var(--card);
  aspect-ratio: 63 / 88;
  margin: calc(var(--card) * -0.7) 0 0 calc(var(--card) * -0.5);
  border-radius: 4.5% / 3.2%;
  box-shadow: 0 0.5cqi 0.7cqi rgba(0, 0, 0, 0.65);
  opacity: 0;
  transform: translate(var(--x), var(--y)) rotate(var(--r));

  img {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: inherit;
  }

  // The sleeve: a soft gloss, and a glint running across once the card lands.
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background:
      linear-gradient(115deg, transparent 38%, rgba(255, 255, 255, 0.45) 50%, transparent 62%) 160% 0 / 300% 100% no-repeat,
      linear-gradient(160deg, rgba(255, 255, 255, 0.14), transparent 45%);
    pointer-events: none;
  }

  &.is-dealt {
    opacity: 1;
    animation: paper-drop 0.6s cubic-bezier(0.3, 0.7, 0.4, 1) calc(0.15s + var(--turn) * 0.38s) backwards;

    &::after {
      animation: paper-glint 0.9s ease calc(0.6s + var(--turn) * 0.38s) backwards;
    }
  }

  &.is-tapped {
    transform: translate(var(--x), var(--y)) rotate(calc(var(--r) + 90deg));
    transition: transform 0.45s cubic-bezier(0.3, 0.8, 0.3, 1.2);
  }

  // The traded cards: out of sight at their owners' edge, offered, and across.
  &--swap {
    z-index: 2;
    transform: translate(var(--from-x), var(--from-y)) rotate(var(--from-r));

    &.is-offered {
      opacity: 1;
      transform: translate(var(--at-x), var(--at-y)) rotate(var(--at-r));
      transition: opacity 0.3s ease, transform 0.7s cubic-bezier(0.2, 0.8, 0.3, 1);
    }

    &.is-traded {
      box-shadow: 0 0 0 0.35cqi $color-accent-light, 0 0 3cqi rgba($color-accent, 0.7);
      transform: translate(var(--to-x), var(--to-y)) rotate(var(--to-r));
      transition: transform 1s cubic-bezier(0.55, 0, 0.25, 1), box-shadow 0.4s ease 0.9s;
    }
  }
}

// A red d20, rolled across the table and landing on 20.
.paper__die {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 5.2cqi;
  height: 5.2cqi;
  margin: -2.6cqi 0 0 -2.6cqi;
  opacity: 0;
  filter: drop-shadow(0 0.4cqi 0.4cqi rgba(0, 0, 0, 0.7));
  transform: translate(-15cqi, 9cqi) rotate(14deg);

  &::before,
  span {
    position: absolute;
    inset: 0;
  }

  &::before {
    content: '';
    clip-path: polygon(50% 0, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%);
    background: conic-gradient(from 30deg, #b3261e 0 60deg, #7d1812 60deg 120deg, #c8402f 120deg 180deg, #6e150f 180deg 240deg, #9c241b 240deg 300deg, #dd5a44 300deg 360deg);
  }

  span {
    display: grid;
    place-items: center;
    padding-top: 0.9cqi;
    clip-path: polygon(50% 14%, 86% 74%, 14% 74%);
    background: #d9473a;
    color: #fff3e0;
    font-family: $font-family-ui;
    font-size: 1.5cqi;
    font-weight: $font-weight-bold;
  }

  &.is-rolled {
    opacity: 1;
    animation: paper-roll 1.1s cubic-bezier(0.2, 0.7, 0.3, 1) 1.7s backwards;
  }
}

// The life pad: lined paper, pencil numbers.
.paper__pad {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 15cqi;
  margin: -6cqi 0 0 -7.5cqi;
  padding: 1.2cqi 1.3cqi 1cqi 2.4cqi;
  background:
    linear-gradient(90deg, transparent 1.6cqi, rgba(#c8402f, 0.5) 1.6cqi 1.75cqi, transparent 1.75cqi),
    repeating-linear-gradient(180deg, transparent 0 2.25cqi, rgba(#4c7bd9, 0.35) 2.25cqi 2.4cqi),
    #f1e9d8;
  box-shadow: 0 0.5cqi 0.8cqi rgba(0, 0, 0, 0.55);
  color: #2b2a33;
  font-family: 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive;
  font-size: 1.55cqi;
  line-height: 2.4cqi;
  opacity: 0;
  transform: translate(29cqi, 16cqi) rotate(-9deg);

  &.is-shown {
    opacity: 1;
    transition: opacity 0.5s ease 0.2s;
  }

  p {
    display: flex;
    gap: 1cqi;
  }

  span {
    flex: 1;
  }

  s {
    position: relative;
    text-decoration: none;

    // Struck through by hand.
    &::after {
      content: '';
      position: absolute;
      top: 52%;
      left: -10%;
      width: 120%;
      height: 0.25cqi;
      background: #2b2a33;
      transform: scaleX(0) rotate(-12deg);
      transform-origin: left;
    }
  }

  b {
    width: 2.2cqi;
    color: #a3201a;
    font-weight: inherit;
    opacity: 0;
  }

  .is-hit {
    s::after {
      transform: scaleX(1) rotate(-12deg);
      transition: transform 0.25s ease 0.5s;
    }

    b {
      opacity: 1;
      transition: opacity 0.3s ease 0.8s;
    }
  }
}

// ── The caption, above the table ─────────────────────────────────────────────
.paper__caption {
  position: absolute;
  top: 3cqi;
  left: 3.5cqi;
  z-index: 2;
  display: grid;
  text-shadow: 0 0.3cqi 1.2cqi #000;

  span {
    @include ui-label(max(0.6rem, 1.7cqi));
    letter-spacing: 0.22em;
    color: $color-accent;
  }

  strong {
    font-family: $font-family-display;
    font-size: max(0.9rem, 3.6cqi);
    font-weight: $font-weight-semibold;
    line-height: 1.2;
  }
}

.paper-caption-enter-active,
.paper-caption-leave-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}

.paper-caption-enter-from,
.paper-caption-leave-to {
  opacity: 0;
  transform: translateX(-1.5cqi);
}

// ── The phone, held up over the table ────────────────────────────────────────
.paper__phone {
  position: absolute;
  bottom: 4cqi;
  left: 50%;
  z-index: 3;
  width: 27cqi;
  aspect-ratio: 9 / 15;
  padding: 0.7cqi;
  border: 1px solid rgba($color-accent, 0.4);
  border-radius: 3cqi;
  background: linear-gradient(160deg, #1b1714, #070606 60%);
  box-shadow: 0 2.5cqi 5cqi -1cqi #000, 0 0 4cqi -1cqi rgba($color-primary-light, 0.45);
  opacity: 0;
  transform: translate(-50%, 90%) rotate(8deg);
  transition: opacity 0.35s ease, transform 0.55s cubic-bezier(0.5, 0, 0.75, 0);

  &.is-shown {
    opacity: 1;
    transform: translate(-50%, 0) rotate(-3deg);
    transition: opacity 0.3s ease, transform 0.7s cubic-bezier(0.2, 0.85, 0.3, 1.05);
  }
}

.paper__screen {
  display: flex;
  flex-direction: column;
  gap: 1cqi;
  height: 100%;
  padding: 2.6cqi 1.6cqi 1.6cqi;
  overflow: hidden;
  border-radius: 2.4cqi;
  background:
    radial-gradient(90% 40% at 50% 0%, rgba($color-primary-dark, 0.5), transparent 70%),
    #0a0808;

  > small {
    @include ui-label(1.25cqi);
    letter-spacing: 0.18em;
    color: $color-primary-light;
  }
}

.paper__form-title {
  margin-top: -0.6cqi;
  font-family: $font-family-display;
  font-size: 2.5cqi;
  font-weight: $font-weight-semibold;
  line-height: 1.1;
}

.paper__rows {
  display: grid;
  gap: 0.8cqi;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    gap: 0.8cqi;
    padding: 0.6cqi;
    border: 1px solid $border-color-strong;
    background: rgba(3, 3, 3, 0.8);
    opacity: 0;
    transform: translateX(3cqi);

    &.is-in {
      opacity: 1;
      transform: none;
      transition: opacity 0.3s ease, transform 0.4s cubic-bezier(0.2, 0.8, 0.3, 1);
      transition-delay: calc(0.6s + var(--turn) * 0.35s);
    }

    &:first-child {
      border-color: rgba($color-accent, 0.6);

      .paper__place {
        color: $color-accent-light;
      }
    }
  }

  img {
    width: 4.6cqi;
    height: 3.2cqi;
    border-radius: 2px;
    object-fit: cover;
  }
}

.paper__place {
  width: 1.6cqi;
  color: $color-text-muted;
  font-family: $font-family-display;
  font-size: 1.8cqi;
  font-weight: $font-weight-bold;
  text-align: center;
}

.paper__portrait {
  display: grid;
  flex: none;
  place-items: center;
  width: 3cqi;
  height: 3cqi;
  border-radius: 50%;
  color: #fff;
  font-size: 1.4cqi;
  font-weight: $font-weight-bold;
}

.paper__who {
  display: grid;
  flex: 1;
  min-width: 0;
  line-height: 1.2;

  strong {
    font-size: 1.45cqi;
  }

  small {
    overflow: hidden;
    color: $color-text-muted;
    font-size: 1.15cqi;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.paper__delta {
  font-family: $font-family-display;
  font-size: 1.5cqi;
  font-weight: $font-weight-bold;
  font-variant-numeric: tabular-nums;
  color: $color-secondary;
  opacity: 0;
  transform: translateY(1cqi) scale(0.6);

  &.is-loss {
    color: $color-primary-light;
  }

  &.is-shown {
    opacity: 1;
    transform: none;
    transition: opacity 0.25s ease, transform 0.4s cubic-bezier(0.3, 1.6, 0.5, 1);
    transition-delay: calc(0.35s + var(--turn) * 0.15s);
  }
}

.paper__save {
  display: grid;
  place-items: center;
  margin-top: auto;
  padding: 1cqi;
  border: 1px solid rgba($color-primary-light, 0.6);
  background: linear-gradient(180deg, rgba($color-primary, 0.6), rgba($color-primary-dark, 0.7));
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: 1.4cqi;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  transition: background 0.3s ease, border-color 0.3s ease, color 0.3s ease;

  &.is-saved {
    border-color: $color-secondary;
    background: rgba($color-secondary, 0.16);
    color: $color-secondary;
    animation: paper-press 0.35s ease;
  }
}

// Back to the start: the table clears, then everything snaps back unseen.
.paper--clearing {
  .paper__card,
  .paper__die,
  .paper__pad {
    opacity: 0 !important;
    transition: opacity 0.5s ease !important;
  }
}

.paper--reset * {
  transition: none !important;
}

.paper--still,
.paper--still * {
  animation: none !important;
  transition: none !important;
}

@media (max-width: #{$breakpoint-lg - 1px}) {
  .paper {
    width: min(100%, calc(34dvh * 1.6));
  }
}

// A phone with the browser's bars showing: the table shrinks, one note at most anyway.
@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 700px) {
  .paper {
    width: min(100%, calc(30dvh * 1.6));
  }
}

// A phone on its side: no room for the notes.
@media (max-height: 480px) {
  .paper-notes {
    display: none !important;
  }

  .paper {
    width: min(100%, calc(58dvh * 1.6));
  }

  .paper__caption span {
    display: none;
  }
}

@keyframes paper-drop {
  from {
    opacity: 0;
    box-shadow: 0 5cqi 4cqi rgba(0, 0, 0, 0.25);
    transform: translate(var(--x), calc(var(--y) + 4cqi)) rotate(calc(var(--r) - 14deg)) translateZ(22cqi) scale(1.1);
  }
  40% {
    opacity: 1;
  }
  75% {
    transform: translate(var(--x), var(--y)) rotate(calc(var(--r) + 1.5deg)) translateZ(0.4cqi);
  }
}

@keyframes paper-glint {
  from { background-position: 160% 0, 0 0; }
  to { background-position: -60% 0, 0 0; }
}

@keyframes paper-roll {
  from {
    opacity: 0;
    transform: translate(-42cqi, 26cqi) rotate(-600deg);
  }
  15% {
    opacity: 1;
  }
  60% {
    transform: translate(-18cqi, 11cqi) rotate(-20deg);
  }
  to {
    transform: translate(-15cqi, 9cqi) rotate(14deg);
  }
}

// The lamp switched on: a flicker, then steady.
@keyframes paper-lamp {
  0% { filter: brightness(0.35) saturate(0.6); }
  15% { filter: none; }
  25% { filter: brightness(0.55) saturate(0.7); }
  35%, 100% { filter: none; }
}

@keyframes paper-press {
  50% { transform: scale(0.95); }
}
</style>
