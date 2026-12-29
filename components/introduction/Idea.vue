<template>
  <IntroductionChapter
    eyebrow="Die Grundidee"
    title="Limited heißt: kein Net-Deck"
    lead="Schluss mit den immer gleichen Decks voller teurer Staples. Dein Kartenpool startet klein und wächst langsam. Besser wird dein Deck durch Spielen und Traden, wie damals in der großen Pause."
  >
    <!-- Played back in two acts: the bought deck everybody knows, thrown out, and then a small
         pool that grows card by card. Everything follows from `step`. -->
    <div
      class="idea"
      :class="{ 'idea--still': still }"
      role="img"
      aria-label="Ein Net-Deck für 1.000 Euro voller bekannter Staples wird aussortiert. Stattdessen wächst ein kleiner Kartenpool Karte für Karte, am Ende durch einen Tausch."
    >
      <div class="idea__heading" :class="{ 'is-shown': step > 0 && !ours }" aria-hidden="true">
        <span>Anderswo</span>
        <strong>Das Net-Deck</strong>
      </div>
      <div class="idea__heading idea__heading--ours" :class="{ 'is-shown': ours }" aria-hidden="true">
        <span>Bei uns</span>
        <strong>Dein Kartenpool</strong>
      </div>

      <!-- Act one: the staples, their price, the stamp. -->
      <div
        v-for="(staple, index) in DEMO_STAPLES"
        :key="staple.name"
        class="idea__staple"
        :class="{ 'is-dealt': step > 0, 'is-refused': step > 1, 'is-gone': ours }"
        :style="{ '--x': index - 2, '--tilt': `${(index - 2) * 8}deg`, '--drop': `${Math.abs(index - 2) ** 2 * 1.3}cqi`, '--turn': index }"
        aria-hidden="true"
      >
        <img :src="staple.card" alt="" draggable="false" />
      </div>
      <p class="idea__price" :class="{ 'is-shown': step > 0 && !ours, 'is-refused': step > 1 }" aria-hidden="true">{{ germanNumber(price, 0) }} €</p>
      <p class="idea__stamp" :class="{ 'is-shown': step === 2 }" aria-hidden="true">Nicht bei uns</p>

      <!-- Act two: a page of a card binder. The last pocket of the first row is traded. -->
      <div class="idea__binder" :class="{ 'is-shown': ours, 'is-trading': step >= TRADE }" aria-hidden="true">
        <div v-for="(card, index) in pockets" :key="index" class="idea__pocket">
          <img
            v-if="card"
            :src="card.card"
            alt=""
            draggable="false"
            class="idea__card"
            :class="{ 'is-in': step >= card.from, 'is-new': card.from > START, 'is-given': index === TRADED && step > TRADE }"
          />
          <template v-if="index === TRADED">
            <img :src="wanted.card" alt="" draggable="false" class="idea__card idea__card--wanted" :class="{ 'is-offered': step >= TRADE, 'is-mine': step > TRADE }" />
            <span class="idea__partner" :class="{ 'is-shown': step >= TRADE }">
              <span class="idea__portrait" :style="{ background: partner.tone }">{{ partner.name[0] }}</span>
              {{ partner.name }}
            </span>
          </template>
        </div>
      </div>
      <Transition name="idea-news">
        <p v-if="ours" :key="news" class="idea__news" :class="{ 'idea__news--gain': step > START && step !== TRADE }" aria-hidden="true">{{ news }}</p>
      </Transition>
    </div>
    <template #notes>
      <ul class="idea-notes">
        <li><strong>Nur Sets, die mal Standard-legal waren.</strong> Commander-Produkte bleiben draußen.</li>
        <li><strong>Geld baut hier kein Deck.</strong> Niemand kauft sich teure Einzelkarten dazu.</li>
        <li><strong>Jede Karte zählt.</strong> Was du öffnest, erspielst und ertauschst, macht dein Deck Stück für Stück besser.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { germanNumber } from '~/utils/introduction'
import { DEMO_BOOSTER, DEMO_COMMANDERS, DEMO_PLAYERS, DEMO_STAPLES } from '~/utils/introductionDemo'

const props = defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const DECK_PRICE = 1000

/** How long each step stays, in ms: empty, staples, stamp, binder, two new cards, offer, traded. */
const STEPS = [450, 2500, 1500, 1700, 1500, 1500, 1500, 3400]
/** The steps the second act begins and its trade is offered at. */
const START = 3
const TRADE = 6

const step = ref(0)
const price = ref(0)
/** Reduced motion: the last picture, standing still. */
const still = ref(false)
const ours = computed(() => step.value >= START)

/** The pocket whose card goes to the other player. */
const TRADED = 3
const partner = DEMO_PLAYERS[0]!
const wanted = DEMO_COMMANDERS.gishath
/** Eight pockets, two of them still empty at the end. `from`: the step a card is there. */
const pockets = Array.from({ length: 8 }, (_, index) => {
  const card = DEMO_BOOSTER[index]
  return card && { ...card, from: index < 4 ? START : index }
})

const news = computed(() => ['Klein anfangen', '+1 aus dem Draft', '+1 aus dem Looster', 'Tauschangebot', 'Getauscht!'][step.value - START] ?? '')

let timer: ReturnType<typeof setTimeout> | undefined
let frame = 0

function countPrice() {
  const began = performance.now()
  const tick = (now: number) => {
    const t = Math.min(1, Math.max(0, now - began) / 1500)
    price.value = Math.round(DECK_PRICE * (1 - (1 - t) ** 3))
    if (t < 1) frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}

function stop() {
  clearTimeout(timer)
  cancelAnimationFrame(frame)
}

function play(at: number) {
  step.value = at
  if (at === 0) price.value = 0
  if (at === 1) countPrice()
  timer = setTimeout(() => play((at + 1) % STEPS.length), STEPS[at])
}

onMounted(() => {
  still.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (still.value) {
    step.value = STEPS.length - 1
    return
  }
  watch(() => props.active, (active) => {
    stop()
    if (active) play(0)
    else step.value = 0
  }, { immediate: true })
})
onBeforeUnmount(stop)
</script>

<style lang="scss" scoped>
.idea {
  // The pockets' measures: the traded cards travel by them.
  --card: 16cqi;
  --gap: 1.6cqi;
  --edge: 2.4cqi;

  position: relative;
  width: min(100%, calc(58dvh * 1.15));
  aspect-ratio: 1.15;
  margin: 0 auto;
  overflow: hidden;
  border: 1px solid rgba($color-accent, 0.25);
  background:
    radial-gradient(60% 55% at 50% 45%, rgba($color-primary-dark, 0.45), transparent 75%),
    rgba(5, 4, 4, 0.85);
  box-shadow: 0 1.5rem 3.5rem -1rem #000;
  container-type: inline-size;
  user-select: none;

  > * {
    position: absolute;
  }
}

.idea__heading {
  top: 3.5cqi;
  left: 4cqi;
  display: grid;
  opacity: 0;
  transform: translateX(-2cqi);
  transition: opacity 0.4s ease, transform 0.4s ease;

  &.is-shown {
    opacity: 1;
    transform: none;
  }

  span {
    @include ui-label(max(0.6rem, 2cqi));
    letter-spacing: 0.22em;
    color: $color-primary-light;
  }

  strong {
    font-family: $font-family-display;
    font-size: max(0.9rem, 4.4cqi);
    font-weight: $font-weight-semibold;
    line-height: 1.2;
  }

  &--ours span {
    color: $color-accent;
  }
}

// ── Act one ──────────────────────────────────────────────────────────────────
.idea__staple {
  top: 19cqi;
  left: 50%;
  width: 27cqi;
  aspect-ratio: 63 / 88;
  margin-left: -13.5cqi;
  opacity: 0;
  transform: translate(calc(var(--x) * 6cqi), -34cqi) rotate(0deg);
  // Back above the stage unseen, for the next round.
  transition: opacity 0.2s ease;

  img {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 4.5% / 3.2%;
    box-shadow: 0 1.4cqi 3cqi rgba(0, 0, 0, 0.75);
    transition: filter 0.35s ease;
  }

  &.is-dealt {
    opacity: 1;
    transform: translate(calc(var(--x) * 15.5cqi), var(--drop)) rotate(var(--tilt));
    transition:
      opacity 0.25s ease calc(var(--turn) * 0.22s),
      transform 0.55s cubic-bezier(0.2, 0.85, 0.3, 1.1) calc(var(--turn) * 0.22s);
  }

  &.is-refused img {
    filter: grayscale(1) brightness(0.5);
  }

  // Swept off the table.
  &.is-gone {
    opacity: 0;
    transform: translate(calc(var(--x) * 21cqi), 62cqi) rotate(calc(var(--tilt) * 4));
    transition:
      opacity 0.5s ease calc(0.15s + var(--turn) * 0.05s),
      transform 0.65s cubic-bezier(0.5, 0, 0.8, 0.4) calc(var(--turn) * 0.05s);
  }
}

.idea__price {
  right: 0;
  bottom: 4cqi;
  left: 0;
  color: $color-accent-light;
  font-family: $font-family-display;
  font-size: 10cqi;
  font-weight: $font-weight-bold;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  text-align: center;
  text-shadow: 0 0.6cqi 2cqi #000;
  opacity: 0;
  transition: opacity 0.3s ease, color 0.3s ease;

  &.is-shown {
    opacity: 1;
  }

  &.is-refused {
    color: $color-text-muted;
    text-decoration: line-through;
    text-decoration-color: $color-primary-light;
    text-decoration-thickness: 0.8cqi;
  }
}

.idea__stamp {
  top: 33cqi;
  left: 50%;
  z-index: 2;
  padding: 0.18em 0.5em;
  border: 0.8cqi solid $color-primary-light;
  background: rgba(5, 4, 4, 0.72);
  color: $color-primary-light;
  font-family: $font-family-display;
  font-size: 8.4cqi;
  font-weight: $font-weight-bold;
  letter-spacing: 0.06em;
  line-height: 1.1;
  text-transform: uppercase;
  white-space: nowrap;
  opacity: 0;
  transform: translateX(-50%) rotate(-9deg);
  transition: opacity 0.25s ease;

  &.is-shown {
    opacity: 1;
    animation: idea-stamp 0.32s cubic-bezier(0.3, 0, 0.6, 1);
  }
}

// ── Act two ──────────────────────────────────────────────────────────────────
.idea__binder {
  top: 18.5cqi;
  left: 50%;
  display: grid;
  grid-template-columns: repeat(4, var(--card));
  gap: var(--gap);
  padding: var(--edge);
  border: 1px solid rgba($color-accent, 0.3);
  background: linear-gradient(160deg, #1b1713, #0a0908);
  box-shadow: 0 2cqi 5cqi -1cqi #000;
  opacity: 0;
  transform: translate(-50%, 4cqi);
  transition: opacity 0.25s ease, transform 0.6s cubic-bezier(0.3, 0.8, 0.3, 1);

  &.is-shown {
    opacity: 1;
    transform: translate(-50%, 0);
    transition-delay: 0.35s;
  }

  // Makes room for the other player on the right.
  &.is-trading {
    transform: translate(calc(-50% - 10cqi), 0);
    transition-delay: 0s;
  }
}

.idea__pocket {
  position: relative;
  width: var(--card);
  aspect-ratio: 63 / 88;
  border: 1px dashed rgba($color-accent, 0.22);
  border-radius: 4.5% / 3.2%;
  background: rgba(0, 0, 0, 0.35);
}

.idea__card {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: 4.5% / 3.2%;
  box-shadow: 0 0.8cqi 1.8cqi rgba(0, 0, 0, 0.6);
  opacity: 0;

  &.is-in {
    opacity: 1;
  }

  &.is-new.is-in {
    animation: idea-arrive 0.75s cubic-bezier(0.2, 0.8, 0.3, 1);
  }

  // From the pocket to the other player's place, one card's width and a bit to the right.
  &.is-given {
    transform: translateX(22cqi);
    filter: brightness(0.6);
    animation: idea-give 0.9s cubic-bezier(0.45, 0, 0.25, 1);
  }

  &--wanted {
    z-index: 1;
    transform: translateX(26cqi);

    &.is-offered {
      opacity: 1;
      transform: translateX(22cqi);
      transition: opacity 0.4s ease 0.25s, transform 0.5s ease 0.25s;
    }

    &.is-mine {
      transform: none;
      box-shadow: 0 0 0 0.4cqi $color-accent-light, 0 0 4cqi rgba($color-accent, 0.75);
      transition: box-shadow 0.4s ease 0.7s;
      animation: idea-take 0.9s cubic-bezier(0.45, 0, 0.25, 1);
    }
  }
}

.idea__partner {
  position: absolute;
  top: calc(100% + 2cqi);
  left: 22cqi;
  display: grid;
  justify-items: center;
  gap: 0.8cqi;
  width: 100%;
  font-size: max(0.7rem, 2.4cqi);
  font-weight: $font-weight-semibold;
  opacity: 0;
  transition: opacity 0.4s ease;

  &.is-shown {
    opacity: 1;
    transition-delay: 0.25s;
  }
}

.idea__portrait {
  display: grid;
  place-items: center;
  width: 8cqi;
  height: 8cqi;
  border: 1px solid rgba($color-accent, 0.6);
  border-radius: 50%;
  font-family: $font-family-display;
  font-size: 4cqi;
}

.idea__news {
  bottom: 4cqi;
  left: 50%;
  padding: 0.4em 1em;
  border: 1px solid rgba($color-accent, 0.4);
  background: rgba(5, 4, 4, 0.9);
  font-family: $font-family-display;
  font-size: max(0.7rem, 3.2cqi);
  font-weight: $font-weight-semibold;
  white-space: nowrap;
  transform: translateX(-50%);

  &--gain {
    border-color: rgba($color-secondary, 0.45);
    color: $color-secondary;
  }
}

.idea-news-enter-active,
.idea-news-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}

.idea-news-enter-from {
  opacity: 0;
  transform: translate(-50%, 1.5cqi);
}

.idea-news-leave-to {
  opacity: 0;
  transform: translate(-50%, -1.5cqi);
}

@keyframes idea-stamp {
  from {
    opacity: 0;
    transform: translateX(-50%) rotate(-3deg) scale(2.4);
  }
  75% {
    opacity: 1;
    transform: translateX(-50%) rotate(-10deg) scale(0.94);
  }
}

@keyframes idea-arrive {
  from {
    opacity: 0;
    transform: translateY(-14cqi) rotate(8deg) scale(1.5);
  }
  50% {
    opacity: 1;
  }
}

@keyframes idea-give {
  from {
    transform: none;
    filter: none;
  }
  50% {
    transform: translate(11cqi, 7cqi) rotate(6deg);
  }
}

@keyframes idea-take {
  from {
    transform: translateX(22cqi);
  }
  50% {
    transform: translate(11cqi, -7cqi) rotate(-6deg) scale(1.12);
  }
}

@media (max-width: #{$breakpoint-lg - 1px}) {
  .idea {
    width: min(100%, calc(40dvh * 1.15));
  }
}

// A phone on its side: a small stage, so its lettering shrinks along; no room for the notes.
@media (max-height: 480px) {
  .idea-notes {
    display: none !important;
  }

  .idea {
    width: min(100%, calc(62dvh * 1.15));
  }

  .idea__heading {
    span {
      display: none;
    }

    strong {
      font-size: 5cqi;
    }
  }

  .idea__news,
  .idea__partner {
    font-size: 3.6cqi;
  }
}

.idea--still,
.idea--still * {
  animation: none !important;
  transition: none !important;
}
</style>
