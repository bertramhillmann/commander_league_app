<template>
  <IntroductionChapter
    eyebrow="Liga-Shop"
    title="Ein Looster für die Verlierer"
    :lead="`Für ${germanNumber(cost)} L‑Punkte gibt es einen Looster: einen Booster aus einem erlaubten Set, den du vor Zeugen öffnest. Jede Karte darin wandert in deinen Pool, und die Liga hat neue Karten.`"
  >
    <!-- The shop, played back: a Looster bought, torn open, and its cards into the pool. -->
    <div ref="stage" class="looster" role="img" aria-label="Im Liga-Shop wird ein Looster gekauft und aufgerissen, seine Karten wandern in den Pool.">
      <div class="looster__wallet" aria-hidden="true"><IconsLPointIcon :size="18" />{{ germanNumber(balance, 0) }}</div>

      <div ref="tile" class="looster__tile" aria-hidden="true">
        <div class="looster__tile-art"><span class="looster__mini-pack"><span>✦</span></span></div>
        <strong>Looster</strong>
        <small>Ein Booster aus einem erlaubten Set</small>
        <span class="looster__price"><IconsLPointIcon :size="16" />{{ germanNumber(cost, 0) }}</span>
        <span ref="buy" class="looster__buy">Kaufen</span>
      </div>

      <div ref="flash" class="looster__flash" aria-hidden="true" />

      <div
        v-for="(item, index) in DEMO_BOOSTER.slice(0, 5)"
        :key="item.name"
        :ref="element => { if (element) cards[index] = element as HTMLElement }"
        class="looster__card"
        :style="{ zIndex: index === 2 ? 2 : 1 }"
        aria-hidden="true"
      >
        <div class="looster__card-inner">
          <div class="looster__back"><span>✦</span></div>
          <img class="looster__face" :src="item.card" alt="" draggable="false" />
        </div>
      </div>

      <div ref="pack" class="looster__pack" aria-hidden="true">
        <div ref="packBody" class="looster__half looster__half--body" :style="{ clipPath: bodyClip }">
          <span class="looster__crimp looster__crimp--bottom" />
          <span class="looster__glyph">✦</span>
          <span class="looster__label">Looster</span>
        </div>
        <div ref="packTop" class="looster__half looster__half--top" :style="{ clipPath: topClip }">
          <span class="looster__crimp looster__crimp--top" />
        </div>
      </div>

      <div ref="pool" class="looster__pool" aria-hidden="true">
        <span>Dein Pool</span>
        <strong>{{ germanNumber(poolCount, 0) }} Karten</strong>
        <em v-if="added">+{{ added }}</em>
      </div>
    </div>
    <template #notes>
      <ul>
        <li><strong>Vor Zeugen geöffnet.</strong> Ein anderes Ligamitglied bestätigt deinen Looster, am Tisch oder per Webcam.</li>
        <li><strong>Einzelkarten und Slots</strong> für Game Changer gibt es im Shop auch.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { germanNumber } from '~/utils/introduction'
import { DEMO_BOOSTER } from '~/utils/introductionDemo'

const props = defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const { settings } = useLeagueSettings()
const cost = computed(() => settings.value.shop.loosterCost)

const START_BALANCE_EXTRA = 120
const POOL = 412
const balance = ref(0)
const poolCount = ref(POOL)
const added = ref(0)

// One torn edge for both halves of the pack, so they fit together (as in shop/PackOpening).
const tearLine = Array.from({ length: 11 }, (_, index) => `${index * 10}% ${index % 2 ? 23.5 : 20}%`)
const topClip = `polygon(0 0, 100% 0, ${[...tearLine].reverse().join(', ')})`
const bodyClip = `polygon(${tearLine.join(', ')}, 100% 100%, 0 100%)`

/** Fanned out, in percent of the stage's width: offset, lift, tilt. The middle one in front. */
const FAN = [
  { x: -30, y: 6, angle: -16 },
  { x: -15, y: 1.6, angle: -8 },
  { x: 0, y: 0, angle: 0 },
  { x: 15, y: 1.6, angle: 8 },
  { x: 30, y: 6, angle: 16 },
]

const stage = ref<HTMLElement | null>(null)
const tile = ref<HTMLElement | null>(null)
const buy = ref<HTMLElement | null>(null)
const flash = ref<HTMLElement | null>(null)
const pack = ref<HTMLElement | null>(null)
const packTop = ref<HTMLElement | null>(null)
const packBody = ref<HTMLElement | null>(null)
const pool = ref<HTMLElement | null>(null)
const cards: HTMLElement[] = []

let running: Animation[] = []
let playing = false
let round = 0

function animate(element: HTMLElement | null | undefined, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  if (!element || !playing) return Promise.resolve()
  const animation = element.animate(keyframes, { fill: 'forwards', ...options })
  running.push(animation)
  return animation.finished.then(() => undefined, () => undefined)
}
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

/** Counts a number from one value to the other over `ms`. */
function count(target: Ref<number>, to: number, ms: number) {
  const from = target.value
  const began = performance.now()
  const tick = (now: number) => {
    if (!playing) return
    const t = Math.min(1, (now - began) / ms)
    target.value = Math.round(from + (to - from) * t)
    if (t < 1) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

function reset() {
  running.forEach(animation => animation.cancel())
  running = []
  for (const card of cards) card.style.opacity = ''

  balance.value = cost.value + START_BALANCE_EXTRA
  poolCount.value = POOL
  added.value = 0
}

async function play(mine: number) {
  const live = () => playing && mine === round
  // A round left behind (the chapter went away and came back) starts nothing new.
  const go: typeof animate = (element, keyframes, options) => (live() ? animate(element, keyframes, options) : Promise.resolve())
  reset()
  await pause(700)
  // 1. Bought: the button gives, the L-Points go.
  await go(buy.value, [{ transform: 'scale(1)' }, { transform: 'scale(0.92)' }, { transform: 'scale(1)' }], { duration: 260 })
  if (!live()) return
  count(balance, START_BALANCE_EXTRA, 500)
  await pause(350)

  // 2. The pack leaves the shop and comes up to the middle.
  void go(tile.value, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.9)' }], { duration: 380, easing: 'ease-in' })
  await go(pack.value, [
    { opacity: 0, transform: 'translate(0, -9cqi) scale(0.42)' },
    { opacity: 1, transform: 'translate(0, -14cqi) scale(0.8) rotate(-8deg)', offset: 0.5 },
    { opacity: 1, transform: 'translate(0, 0) scale(1) rotate(0deg)' },
  ], { duration: 620, easing: 'cubic-bezier(0.22, 0.8, 0.3, 1)' })

  // 3. A shake, then it rips: the top flies off, light spills out.
  await go(pack.value, [
    { transform: 'rotate(0deg)' },
    { transform: 'rotate(-4deg) scale(1.02)' },
    { transform: 'rotate(4deg) scale(1.03)' },
    { transform: 'rotate(-3deg) scale(1.03)' },
    { transform: 'rotate(0deg) scale(1)' },
  ], { duration: 340, easing: 'ease-in-out' })
  if (!live()) return
  for (const card of cards) card.style.opacity = '1'
  void go(flash.value, [
    { opacity: 0, transform: 'scale(0.4)' },
    { opacity: 1, transform: 'scale(1)', offset: 0.3 },
    { opacity: 0, transform: 'scale(1.5)' },
  ], { duration: 560, easing: 'ease-out' })
  void go(packTop.value, [
    { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
    { transform: 'translate(5cqi, -7cqi) rotate(14deg)', opacity: 1, offset: 0.35 },
    { transform: 'translate(18cqi, -26cqi) rotate(48deg)', opacity: 0 },
  ], { duration: 560, easing: 'cubic-bezier(0.3, 0.6, 0.4, 1)' })
  await pause(150)

  // 4. The cards come up out of the pack, the empty pack drops away.
  const rise = cards.map((card, index) => go(card, [
    { transform: 'translate(0, 2cqi)' },
    { transform: `translate(0, ${-22 - index * 0.5}cqi)` },
  ], { duration: 440, delay: index * 45, easing: 'cubic-bezier(0.25, 0.9, 0.35, 1)' }))
  void go(packBody.value, [
    { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
    { transform: 'translate(0, 40cqi) rotate(7deg)', opacity: 0 },
  ], { duration: 560, delay: 200, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)' })
  await Promise.all(rise)
  if (!live()) return

  // 5. They fan out and turn face up.
  await Promise.all(cards.map((card, index) => {
    const spot = FAN[index]!
    void go(card.firstElementChild as HTMLElement, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }], { duration: 520, delay: 120 + index * 70, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' })
    return go(card, [
      { transform: `translate(0, ${-22 - index * 0.5}cqi) rotate(0deg)` },
      { transform: `translate(${spot.x}cqi, ${spot.y - 4}cqi) rotate(${spot.angle}deg)` },
    ], { duration: 560, delay: index * 40, easing: 'cubic-bezier(0.2, 0.85, 0.3, 1.1)' })
  }))
  await pause(1500)
  if (!live()) return

  // 6. Into the pool, one after the other.
  await Promise.all(cards.map((card, index) => {
    const spot = FAN[index]!
    return go(card, [
      { transform: `translate(${spot.x}cqi, ${spot.y - 4}cqi) rotate(${spot.angle}deg) scale(1)`, opacity: 1 },
      { transform: 'translate(0, 30cqi) rotate(0deg) scale(0.25)', opacity: 0 },
    ], { duration: 480, delay: index * 110, easing: 'cubic-bezier(0.5, 0, 0.75, 0.3)' }).then(() => {
      if (!live()) return
      added.value = 14 * (index + 1) / cards.length | 0
      poolCount.value = POOL + added.value
      void go(pool.value, [{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 220 })
    })
  }))
  await pause(1800)
  if (!live()) return
  void play(mine)
}

onMounted(() => {
  balance.value = cost.value + START_BALANCE_EXTRA
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  watch(() => props.active, (active) => {
    round++
    playing = Boolean(active) && !calm
    if (playing) void play(round)
    else reset()
  }, { immediate: true })
})
onBeforeUnmount(() => {
  playing = false
  running.forEach(animation => animation.cancel())
})
</script>

<style lang="scss" scoped>
// The L-Points icon's amethyst (assets/img/icons/l_points.svg).
$lp-light: #c0a2fb;

.looster {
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

.looster__wallet {
  top: 3cqi;
  right: 3cqi;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0.35em 0.7em;
  border: 1px solid rgba($lp-light, 0.35);
  background: rgba(5, 4, 4, 0.85);
  color: $lp-light;
  font-family: $font-family-display;
  font-size: max(0.8rem, 2.6cqi);
  font-weight: $font-weight-semibold;
  font-variant-numeric: tabular-nums;
}

// The shop's item: the pack's picture, the price, the button.
.looster__tile {
  top: 50%;
  left: 50%;
  display: grid;
  justify-items: center;
  gap: 1.2cqi;
  width: 38cqi;
  margin: -31cqi 0 0 -19cqi;
  padding: 0 0 2.5cqi;
  border: 1px solid $border-color-strong;
  background: $color-bg-card;
  font-size: max(0.6rem, 2.3cqi);
  text-align: center;

  strong {
    font-family: $font-family-display;
    font-size: 1.5em;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  small {
    padding: 0 1em;
    color: $color-text-muted;
    font-size: 0.85em;
    line-height: 1.3;
  }
}

.looster__tile-art {
  display: grid;
  place-items: center;
  width: 100%;
  height: 26cqi;
  background:
    radial-gradient(60% 70% at 50% 50%, rgba($color-primary, 0.45), transparent 75%),
    #0b0908;
}

.looster__mini-pack {
  display: grid;
  place-items: center;
  width: 13cqi;
  height: 19.5cqi;
  border: 1px solid rgba($color-accent, 0.75);
  background: linear-gradient(115deg, transparent 30%, rgba(255, 255, 255, 0.1) 45%, transparent 60%), linear-gradient(180deg, #7a0b0b, #3e0505);
  color: $color-accent;
  font-size: 5cqi;
  box-shadow: 0 1cqi 2cqi rgba(0, 0, 0, 0.7);
}

.looster__price {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: $color-accent-light;
  font-family: $font-family-display;
  font-size: 1.4em;
  font-weight: $font-weight-semibold;
}

.looster__buy {
  padding: 0.7em 2.4em;
  @include button-major(1em);
}

// The pack, the size of a real one next to the cards.
.looster__pack {
  top: 50%;
  left: 50%;
  z-index: 3;
  width: 22cqi;
  height: 33cqi;
  margin: -18cqi 0 0 -11cqi;
  opacity: 0;
  filter: drop-shadow(0 2.5cqi 4cqi rgba(0, 0, 0, 0.75));
}

.looster__half {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border: 1px solid rgba($color-accent, 0.75);
  background:
    linear-gradient(115deg, transparent 30%, rgba(255, 255, 255, 0.1) 45%, transparent 60%),
    repeating-linear-gradient(45deg, rgba($color-accent, 0.06) 0 1px, transparent 1px 9px),
    linear-gradient(180deg, #7a0b0b, #3e0505);
  box-shadow: inset 0 0 0 4px rgba(0, 0, 0, 0.3), inset 0 0 0 5px rgba($color-accent, 0.35);

  &--top { z-index: 2; }
  &--body { z-index: 1; }
}

.looster__crimp {
  position: absolute;
  left: 0;
  right: 0;
  height: 2.2cqi;
  background: repeating-linear-gradient(90deg, rgba($color-accent, 0.55) 0 2px, rgba(0, 0, 0, 0.35) 2px 5px);
  opacity: 0.7;

  &--top { top: 0; }
  &--bottom { bottom: 0; }
}

.looster__glyph {
  color: $color-accent;
  font-size: 7cqi;
  text-shadow: 0 0 3cqi rgba($color-accent, 0.7);
}

.looster__label {
  position: absolute;
  bottom: 4.5cqi;
  @include ui-label(max(0.5rem, 1.7cqi));
  letter-spacing: 0.3em;
  color: $color-accent-light;
}

.looster__flash {
  top: 50%;
  left: 50%;
  z-index: 5;
  width: 48cqi;
  height: 28cqi;
  margin: -30cqi 0 0 -24cqi;
  border-radius: 50%;
  background: radial-gradient(closest-side, rgba(255, 240, 205, 0.95), rgba($color-accent, 0.45) 45%, transparent 75%);
  filter: blur(6px);
  opacity: 0;
  pointer-events: none;
}

.looster__card {
  top: 50%;
  left: 50%;
  width: 17cqi;
  aspect-ratio: 63 / 88;
  margin: -12cqi 0 0 -8.5cqi;
  perspective: 900px;
  opacity: 0;
  transform: translate(0, 2cqi);
}

.looster__card-inner {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
}

.looster__back,
.looster__face {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: 4.5% / 3.2%;
  backface-visibility: hidden;
  box-shadow: 0 1.4cqi 3cqi rgba(0, 0, 0, 0.7);
}

.looster__back {
  display: grid;
  place-items: center;
  border: 1px solid rgba($color-accent, 0.45);
  background:
    radial-gradient(ellipse 34% 40% at 50% 50%, rgba($color-accent, 0.16), transparent 70%),
    repeating-linear-gradient(45deg, rgba($color-accent, 0.06) 0 1px, transparent 1px 7px),
    linear-gradient(160deg, #1b1713, #0a0908);
  color: rgba($color-accent, 0.8);
  font-size: 4cqi;
}

.looster__face {
  object-fit: cover;
  transform: rotateY(180deg);
}

.looster__pool {
  left: 50%;
  bottom: 3cqi;
  display: flex;
  align-items: baseline;
  gap: 0.6em;
  padding: 0.5em 1em;
  border: 1px solid rgba($color-secondary, 0.45);
  background: rgba(5, 4, 4, 0.9);
  font-size: max(0.7rem, 2.3cqi);
  white-space: nowrap;
  translate: -50% 0;

  span {
    @include ui-label(0.8em);
    color: $color-text-muted;
  }

  strong {
    font-family: $font-family-display;
    font-variant-numeric: tabular-nums;
  }

  em {
    color: $color-secondary;
    font-style: normal;
    font-weight: $font-weight-semibold;
  }
}

@media (max-width: #{$breakpoint-lg - 1px}) {
  .looster {
    width: min(100%, calc(40dvh * 1.15));
  }
}

// Still: the shop item, nothing flying.
@media (prefers-reduced-motion: reduce) {
  .looster__card,
  .looster__pack,
  .looster__flash {
    display: none;
  }
}
</style>
