<script setup lang="ts">
/**
 * Buying a Looster: the pack flies from the shop item to the middle of the
 * screen, is torn open and fans out its cards. Then `done` opens the purchase
 * dialog. A click skips ahead to it; Escape calls the purchase off (`cancel`).
 */
const props = defineProps<{
  /** Where the pack starts: the clicked item's artwork. Without it the pack rises from below. */
  origin: DOMRect | null
}>()

const emit = defineEmits<{ done: []; cancel: [] }>()

const PACK_WIDTH = 150
const PACK_HEIGHT = 230
/** Width the fanned cards need; narrower screens shrink the whole stage. */
const STAGE_WIDTH = 540

/** Fanned out: offset, lift and tilt of each card, left to right. The middle one is the rare. */
const FAN = [
  { x: -170, y: 34, angle: -18, tone: 'white' },
  { x: -86, y: 9, angle: -9, tone: 'blue' },
  { x: 0, y: 0, angle: 0, tone: 'rare' },
  { x: 86, y: 9, angle: 9, tone: 'red' },
  { x: 170, y: 34, angle: 18, tone: 'green' },
] as const

// One torn edge for both halves of the pack, so they fit together.
const tearLine = Array.from({ length: 11 }, (_, index) => `${index * 10}% ${index % 2 ? 23.5 : 20}%`)
const topClip = `polygon(0 0, 100% 0, ${[...tearLine].reverse().join(', ')})`
const bodyClip = `polygon(${tearLine.join(', ')}, 100% 100%, 0 100%)`

const root = ref<HTMLElement | null>(null)
const pack = ref<HTMLElement | null>(null)
const packTop = ref<HTMLElement | null>(null)
const packBody = ref<HTMLElement | null>(null)
const flash = ref<HTMLElement | null>(null)
const cards = ref<HTMLElement[]>([])
const revealed = ref(false)

const stageScale = ref(1)
const running = new Set<Animation>()
let ended = false

function animate(element: HTMLElement | null | undefined, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  if (!element || ended) return Promise.resolve()
  const animation = element.animate(keyframes, { fill: 'forwards', ...options })
  running.add(animation)
  return animation.finished.then(() => { running.delete(animation) })
}

function pause(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function finish(event: 'done' | 'cancel') {
  if (ended) return
  ended = true
  // Frozen where they are, for the fade-out; cancelled they would jump back.
  for (const animation of running) animation.pause()
  running.clear()
  if (event === 'done') emit('done')
  else emit('cancel')
}

async function play() {
  const scale = stageScale.value
  const origin = props.origin
  const startX = origin ? (origin.left + origin.width / 2 - window.innerWidth / 2) / scale : 0
  const startY = origin ? (origin.top + origin.height / 2 - window.innerHeight / 2) / scale : window.innerHeight / scale
  const startSize = origin ? Math.max(0.2, origin.width / (PACK_WIDTH * scale)) : 0.6

  // 1. Flight: up in an arc, turning a little, then settling in the middle.
  await animate(pack.value, [
    { transform: `translate(${startX}px, ${startY}px) scale(${startSize}) rotate(0deg)`, opacity: 0.7 },
    { transform: `translate(${startX * 0.35}px, ${startY * 0.35 - 70}px) scale(${(startSize + 1) / 2}) rotate(-10deg)`, opacity: 1, offset: 0.55 },
    { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
  ], { duration: 620, easing: 'cubic-bezier(0.22, 0.8, 0.3, 1)' })

  // 2. A shake before it gives.
  await animate(pack.value, [
    { transform: 'rotate(0deg)' },
    { transform: 'rotate(-4deg) scale(1.02)' },
    { transform: 'rotate(4deg) scale(1.03)' },
    { transform: 'rotate(-3deg) scale(1.03)' },
    { transform: 'rotate(2deg) scale(1.02)' },
    { transform: 'rotate(0deg) scale(1)' },
  ], { duration: 340, easing: 'ease-in-out' })

  // 3. Rip: the top tears off, light spills out.
  if (ended) return
  for (const card of cards.value) card.style.opacity = '1'
  void animate(flash.value, [
    { opacity: 0, transform: 'scale(0.4)' },
    { opacity: 1, transform: 'scale(1)', offset: 0.3 },
    { opacity: 0, transform: 'scale(1.5)' },
  ], { duration: 560, easing: 'ease-out' })
  void animate(packTop.value, [
    { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
    { transform: 'translate(36px, -48px) rotate(14deg)', opacity: 1, offset: 0.35 },
    { transform: 'translate(130px, -190px) rotate(48deg)', opacity: 0 },
  ], { duration: 560, easing: 'cubic-bezier(0.3, 0.6, 0.4, 1)' })
  await pause(160)

  // 4. The cards come up out of the pack, the empty pack drops away.
  const rise = cards.value.map((card, index) => animate(card, [
    { transform: 'translate(0, 12px)' },
    { transform: `translate(0, ${-170 - index * 4}px)` },
  ], { duration: 440, delay: index * 45, easing: 'cubic-bezier(0.25, 0.9, 0.35, 1)' }))
  void animate(packBody.value, [
    { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
    { transform: 'translate(0, 300px) rotate(7deg)', opacity: 0 },
  ], { duration: 560, delay: 200, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)' })
  await Promise.all(rise)

  // 5. They fan out and turn face up.
  if (ended) return
  const fan = cards.value.map((card, index) => {
    const spot = FAN[index]!
    const lift = -170 - index * 4
    const inner = card.querySelector<HTMLElement>('.pack-card__inner')
    void animate(inner, [
      { transform: 'rotateY(0deg)' },
      { transform: 'rotateY(180deg)' },
    ], { duration: 520, delay: 120 + index * 70, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' })
    return animate(card, [
      { transform: `translate(0, ${lift}px) rotate(0deg)` },
      { transform: `translate(${spot.x}px, ${spot.y}px) rotate(${spot.angle}deg)` },
    ], { duration: 560, delay: index * 40, easing: 'cubic-bezier(0.2, 0.85, 0.3, 1.1)' })
  })
  await Promise.all(fan)
  revealed.value = true

  // 6. A moment to look, then the dialog.
  await pause(750)
  finish('done')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.stopPropagation()
    finish('cancel')
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    finish('done')
  }
}

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finish('done')
    return
  }
  stageScale.value = Math.min(1, window.innerWidth / STAGE_WIDTH, window.innerHeight / 620)
  window.addEventListener('keydown', onKeydown, true)
  root.value?.focus({ preventScroll: true })
  play().catch(() => { /* cancelled by a skip */ })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  ended = true
  for (const animation of running) animation.cancel()
  running.clear()
})
</script>

<template>
  <div
    ref="root"
    class="pack-opening"
    role="status"
    aria-label="Opening the Looster. Click to skip."
    tabindex="-1"
    @click="finish('done')"
  >
    <div class="pack-opening__stage" :style="{ transform: `scale(${stageScale})` }" aria-hidden="true">
      <div ref="flash" class="pack-opening__flash" />

      <div
        v-for="(spot, index) in FAN"
        :key="index"
        :ref="(el) => { if (el) cards[index] = el as HTMLElement }"
        class="pack-card"
        :class="[`pack-card--${spot.tone}`, { 'pack-card--revealed': revealed }]"
        :style="{ zIndex: index === 2 ? 2 : 1 }"
      >
        <div class="pack-card__inner">
          <div class="pack-card__back"><span class="pack-card__back-glyph">✦</span></div>
          <div class="pack-card__face">
            <span class="pack-card__title" />
            <span class="pack-card__art" />
            <span class="pack-card__type" />
            <span class="pack-card__text" />
            <span class="pack-card__text pack-card__text--short" />
          </div>
        </div>
      </div>

      <div ref="pack" class="pack" :style="{ width: `${PACK_WIDTH}px`, height: `${PACK_HEIGHT}px` }">
        <div ref="packBody" class="pack__half pack__half--body" :style="{ clipPath: bodyClip }">
          <span class="pack__crimp pack__crimp--bottom" />
          <span class="pack__glyph">✦</span>
          <span class="pack__label">Looster</span>
        </div>
        <div ref="packTop" class="pack__half pack__half--top" :style="{ clipPath: topClip }">
          <span class="pack__crimp pack__crimp--top" />
        </div>
      </div>
    </div>

    <p class="pack-opening__hint">Click to skip</p>
  </div>
</template>

<style scoped lang="scss">
$card-width: 120px;
$card-height: 168px;

.pack-opening {
  position: fixed;
  inset: 0;
  z-index: 1300;
  overflow: hidden;
  cursor: pointer;
  outline: none;
  animation: pack-fade-in 320ms ease-out;
  // The purchase dialog's own backdrop, so the hand-over does not flicker.
  background:
    radial-gradient(80% 60% at 50% 0%, rgba($color-primary-dark, 0.35), transparent 70%),
    rgba(3, 3, 3, 0.82);

  &__stage {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 0;
    height: 0;
  }

  &__flash {
    position: absolute;
    top: -150px;
    left: -170px;
    z-index: 5;
    width: 340px;
    height: 200px;
    border-radius: 50%;
    background: radial-gradient(closest-side, rgba(255, 240, 205, 0.95), rgba($color-accent, 0.45) 45%, transparent 75%);
    filter: blur(6px);
    opacity: 0;
    pointer-events: none;
  }

  &__hint {
    position: absolute;
    bottom: $spacing-6;
    left: 0;
    right: 0;
    margin: 0;
    text-align: center;
    @include ui-label(0.62rem);
    letter-spacing: 0.18em;
    color: $color-text-muted;
    opacity: 0;
    animation: pack-hint-in 400ms ease 900ms forwards;
  }
}

// ── The pack ──────────────────────────────────────────────────────────────────

.pack {
  position: absolute;
  top: -115px;
  left: -75px;
  z-index: 3;
  filter: drop-shadow(0 18px 30px rgba(0, 0, 0, 0.75));

  &__half {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    border: 1px solid rgba($color-accent, 0.75);
    background:
      linear-gradient(115deg, transparent 30%, rgba(255, 255, 255, 0.1) 45%, transparent 60%),
      repeating-linear-gradient(45deg, rgba($color-accent, 0.06) 0 1px, transparent 1px 9px),
      linear-gradient(180deg, #7a0b0b, #3e0505);
    box-shadow:
      inset 0 0 0 4px rgba(0, 0, 0, 0.3),
      inset 0 0 0 5px rgba($color-accent, 0.35);

    &--top { z-index: 2; }
    &--body { z-index: 1; }
  }

  // The sealed seams at either end.
  &__crimp {
    position: absolute;
    left: 0;
    right: 0;
    height: 16px;
    background: repeating-linear-gradient(90deg, rgba($color-accent, 0.55) 0 2px, rgba(0, 0, 0, 0.35) 2px 5px);
    opacity: 0.7;

    &--top { top: 0; }
    &--bottom { bottom: 0; }
  }

  &__glyph {
    font-size: 3rem;
    color: $color-accent;
    text-shadow: 0 0 22px rgba($color-accent, 0.7);
  }

  &__label {
    position: absolute;
    bottom: 32px;
    @include ui-label(0.66rem);
    letter-spacing: 0.3em;
    color: $color-accent-light;
  }
}

// ── The cards ─────────────────────────────────────────────────────────────────

.pack-card {
  position: absolute;
  top: -84px;
  left: -60px;
  width: $card-width;
  height: $card-height;
  perspective: 900px;
  opacity: 0; // shown once the pack is torn
  transform: translate(0, 12px);

  &__inner {
    position: relative;
    width: 100%;
    height: 100%;
    transform-style: preserve-3d;
  }

  &__back,
  &__face {
    position: absolute;
    inset: 0;
    backface-visibility: hidden;
    border-radius: 6px;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.7);
  }

  &__back {
    display: grid;
    place-items: center;
    border: 1px solid rgba($color-accent, 0.45);
    background:
      radial-gradient(ellipse 34% 40% at 50% 50%, rgba($color-accent, 0.16), transparent 70%),
      repeating-linear-gradient(45deg, rgba($color-accent, 0.06) 0 1px, transparent 1px 7px),
      linear-gradient(160deg, #1b1713, #0a0908);
  }

  &__back-glyph {
    font-size: 1.8rem;
    color: rgba($color-accent, 0.8);
    text-shadow: 0 0 12px rgba($color-accent, 0.5);
  }

  // Face up: a frame in the card's colour, with art box and text lines.
  &__face {
    --tone: #8a8478;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    overflow: hidden;
    border: 1px solid rgba($color-accent, 0.6);
    background: linear-gradient(170deg, color-mix(in srgb, var(--tone) 45%, #14110e), #0c0a09);
    transform: rotateY(180deg);
  }

  &__title,
  &__type {
    height: 12px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--tone) 30%, #2a241d);
    box-shadow: inset 0 0 0 1px rgba($color-accent, 0.25);
  }

  &__art {
    flex: 1;
    border-radius: 2px;
    background:
      radial-gradient(circle at 30% 30%, rgba(255, 255, 255, 0.35), transparent 45%),
      linear-gradient(200deg, var(--tone), color-mix(in srgb, var(--tone) 40%, #000));
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.5);
  }

  &__text {
    height: 5px;
    margin: 0 4px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.14);

    &--short { margin-right: 34px; }
  }

  &--white .pack-card__face { --tone: #d9cfb4; }
  &--blue .pack-card__face { --tone: #3d6fb4; }
  &--red .pack-card__face { --tone: #b8402f; }
  &--green .pack-card__face { --tone: #3f8a4b; }

  // The rare in the middle: gilt, with a sheen running over it once it lies face up.
  &--rare .pack-card__face {
    --tone: #{$color-accent};
    border-color: $color-accent-light;

    &::after {
      content: '';
      position: absolute;
      inset: -40%;
      background: linear-gradient(115deg, transparent 40%, rgba(255, 245, 220, 0.55) 50%, transparent 60%);
      transform: translateX(-60%);
    }
  }

  &--rare.pack-card--revealed .pack-card__face {
    box-shadow:
      0 0 26px rgba($color-accent, 0.55),
      0 10px 24px rgba(0, 0, 0, 0.7);

    &::after { animation: pack-sheen 900ms ease-out forwards; }
  }
}

@keyframes pack-sheen {
  to { transform: translateX(60%); }
}

@keyframes pack-fade-in {
  from { opacity: 0; }
}

@keyframes pack-hint-in {
  to { opacity: 1; }
}
</style>
