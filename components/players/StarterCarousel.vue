<template>
  <!-- A coverflow of booster displays to swipe through: the starting display page and the introduction. -->
  <div class="starter-carousel">
    <div
      class="carousel"
      tabindex="0"
      role="listbox"
      :aria-label="label"
      :aria-activedescendant="`starter-${sets[model]?.set}`"
      @keydown.left.prevent="step(-1)"
      @keydown.right.prevent="step(1)"
      @keydown.enter.prevent="sets[model] && emit('choose', sets[model])"
      :class="{ 'carousel--dragging': dragging }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="endDrag"
      @lostpointercapture.self="endDrag"
      @click.capture="swallowClickAfterDrag"
    >
      <article
        v-for="(set, position) in sets"
        :id="`starter-${set.set}`"
        :key="set.set"
        class="slide"
        :class="{ 'slide--active': position === model }"
        :style="slideStyle(position)"
        role="option"
        :aria-selected="position === model"
        :aria-hidden="Math.abs(circularOffset(position)) > 2"
        @click="position === model ? undefined : goTo(position)"
      >
        <div class="slide__art" :class="{ 'slide__art--empty': !set.coverUrl || broken.has(set.set) }">
          <img v-if="set.coverUrl && seen.has(set.set) && !broken.has(set.set)" :src="set.coverUrl" alt="" class="slide__img" draggable="false" decoding="async" @error="broken.add(set.set)" />
        </div>
        <div class="slide__plate">
          <!-- The set symbol, over the seam between art and name. -->
          <span class="slide__sigil" aria-hidden="true">
            <!-- The symbol as a mask over polished gilt: lit like the title. -->
            <span class="slide__icon" :style="{ '--set-icon': `url(https://svgs.scryfall.io/sets/${set.set}.svg)` }" />
          </span>
          <h2 class="slide__name"><span class="gilt-line">{{ set.name || set.set.toUpperCase() }}</span></h2>
          <p class="slide__meta">
            <slot name="meta" :set="set">{{ set.boosters }} {{ boosterKindLabel(set.playBoosters, set.boosters) }} · {{ set.expectedCards }} cards</slot>
          </p>
          <p v-if="set.coverCredit" class="slide__credit">{{ set.coverCredit.card }} · art by {{ set.coverCredit.artist }}</p>
        </div>
      </article>
    </div>

    <div v-if="sets.length > 1" class="chooser__controls">
      <button type="button" class="chooser__arrow" :aria-label="previousLabel" @click="step(-1)">‹</button>
      <span class="chooser__count">{{ model + 1 }} / {{ sets.length }}</span>
      <button type="button" class="chooser__arrow" :aria-label="nextLabel" @click="step(1)">›</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { boosterKindLabel, type StarterSetView } from '~/utils/starterSets'

const props = withDefaults(defineProps<{
  sets: StarterSetView[]
  label: string
  previousLabel?: string
  nextLabel?: string
}>(), { previousLabel: 'Previous display', nextLabel: 'Next display' })
/** Position of the display in front. */
const model = defineModel<number>({ default: 0 })
/** Enter on the display in front. */
const emit = defineEmits<{ choose: [set: StarterSetView] }>()

// The carousel is a ring: past the last display comes the first again, both ways.

/** Where a slide sits relative to the front one, the short way round: 0 in front, negative to the left. */
function circularOffset(position: number, center = model.value) {
  const count = props.sets.length
  if (!count) return 0
  const offset = (((position - center) % count) + count) % count
  return offset > count / 2 ? offset - count : offset
}

/** Slides that wrap round to the other side on this move: they jump there instead of flying across. */
const jumping = ref(new Set<number>())

function goTo(target: number) {
  const count = props.sets.length
  if (!count) return
  const next = ((target % count) + count) % count
  const delta = circularOffset(next)
  jumping.value = new Set(props.sets.flatMap((_set, position) =>
    circularOffset(position, next) === circularOffset(position) - delta ? [] : [position]))
  model.value = next
}

function step(delta: number) {
  goTo(model.value + delta)
}

/** Opacity by distance from the front: 1, 0.75, 0.35, then gone; in between while dragged. */
const FADE = [1, 0.75, 0.35, 0]

/** A coverflow: the chosen display in front, its neighbours turned away to the sides. */
function slideStyle(position: number) {
  // While dragged, every slide follows the pointer by a fraction of a step.
  const offset = circularOffset(position) + drag.value
  const distance = Math.abs(offset)
  const near = Math.min(distance, 1)
  const at = Math.min(distance, FADE.length - 1)
  const opacity = FADE[Math.floor(at)]! + (FADE[Math.ceil(at)]! - FADE[Math.floor(at)]!) * (at - Math.floor(at))
  return {
    transform: `translateX(${offset * 58}%) translateZ(${-distance * 140}px) rotateY(${Math.max(-1, Math.min(1, offset)) * -32}deg) scale(${1 - near * 0.14})`,
    zIndex: String(20 - Math.round(distance)),
    opacity: String(opacity),
    pointerEvents: distance > 2 ? 'none' : 'auto',
    ...(jumping.value.has(position) ? { transition: 'opacity 420ms ease' } : {}),
  } as Record<string, string>
}

// Swiping, with a finger or the mouse: the slides follow the pointer, and on release
// the carousel settles on the display nearest the front.
let pointerStart: { x: number, y: number, id: number } | null = null
/** How far the slides are dragged, in steps: positive to the right. */
const drag = ref(0)
const dragging = ref(false)
/** A drag ends with a click on whatever slide is under the pointer: that click is not a choice. */
let dragged = false

/** One step of the coverflow in pixels: 58 % of a slide's width. */
function stepWidth(target: EventTarget | null) {
  const slide = (target as HTMLElement | null)?.closest('.carousel')?.querySelector<HTMLElement>('.slide')
  return Math.max(1, (slide?.offsetWidth ?? 300) * 0.58)
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0) return
  pointerStart = { x: event.clientX, y: event.clientY, id: event.pointerId }
  dragged = false
}
function onPointerMove(event: PointerEvent) {
  if (!pointerStart || event.pointerId !== pointerStart.id) return
  const dx = event.clientX - pointerStart.x
  const dy = event.clientY - pointerStart.y
  if (!dragging.value) {
    // A small wobble is still a click; up and down is the page's.
    if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return
    dragging.value = true
    dragged = true
    // A finger is already captured by the slide under it; taking it over makes that slide
    // lose its capture, hence .self on lostpointercapture above.
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }
  // At most two steps at once, as far as the slides are shown.
  drag.value = Math.max(-2, Math.min(2, dx / stepWidth(event.currentTarget)))
}
function onPointerUp(event: PointerEvent) {
  if (!pointerStart) return
  const dx = event.clientX - pointerStart.x
  const dy = event.clientY - pointerStart.y
  const steps = dragging.value
    ? Math.round(drag.value) || (Math.abs(dx) > 40 ? Math.sign(dx) : 0)
    // A quick flick that never counted as a drag.
    : Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0
  endDrag()
  if (steps) goTo(model.value - steps)
}
function endDrag() {
  pointerStart = null
  dragging.value = false
  drag.value = 0
}
function swallowClickAfterDrag(event: MouseEvent) {
  if (!dragged) return
  dragged = false
  event.stopPropagation()
  event.preventDefault()
}

// Covers load once their display comes near the front: the slides all lie on top of each
// other, so the browser's own lazy loading would fetch every one of them at once.
const seen = ref(new Set<string>())
/** Covers that did not load: their display shows the plain plate instead of a broken image. */
const broken = ref(new Set<string>())
watch([model, () => props.sets], () => {
  props.sets.forEach((set, position) => {
    if (Math.abs(circularOffset(position)) <= 2) seen.value.add(set.set)
  })
}, { immediate: true })
</script>

<style lang="scss" scoped>
.starter-carousel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-6;
  width: 100%;
}

.gilt-line {
  @include gilt-line;
}

.carousel {
  display: grid;
  justify-items: center;
  width: 100%;
  padding: $spacing-4 0;
  perspective: 1400px;
  touch-action: pan-y;
  user-select: none;
  outline: none;
  cursor: grab;

  // Following the pointer: no easing behind it.
  &--dragging {
    cursor: grabbing;

    .slide {
      transition: none;
    }
  }

  &:focus-visible .slide--active {
    box-shadow: 0 0 0 2px $color-accent, 0 2.5rem 5rem -1rem rgba(0, 0, 0, 0.9);
  }
}

.slide {
  position: relative;
  grid-area: 1 / 1;
  display: flex;
  flex-direction: column;
  width: min(80vw, 30rem);
  background: #050404;
  box-shadow: 0 2.5rem 5rem -1rem rgba(0, 0, 0, 0.9);
  cursor: pointer;
  transform-style: preserve-3d;
  transition: transform 520ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 420ms ease;

  // The gilt bar on top, as on the login card.
  &::before {
    content: '';
    position: absolute;
    top: -2px;
    left: 0;
    right: 0;
    z-index: 2;
    height: 3px;
    background: linear-gradient(90deg, $color-accent-dark, $color-accent 50%, $color-accent-dark);
  }

  // The front one is there to be swiped.
  &--active {
    cursor: inherit;
  }
}

.slide__art {
  position: relative;
  aspect-ratio: 626 / 457;
  overflow: hidden;
  background:
    radial-gradient(70% 70% at 50% 40%, rgba($color-primary, 0.35), transparent 70%),
    #0b0908;

  // Fades the art into the name plate: fully opaque at the bottom, and a pixel past it,
  // so no sub-pixel seam shows while the art zooms in the turned (3D) slide.
  &::after {
    content: '';
    position: absolute;
    inset: 0 0 -1px;
    z-index: 1;
    background: linear-gradient(180deg, transparent 55%, rgba(5, 4, 4, 0.92) 88%, #050404 100%);
    pointer-events: none;
  }
}

.slide__img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.02);
  transition: transform 6s ease;

  .slide--active & {
    transform: scale(1.08);
  }
}

.slide__sigil {
  position: relative;
  z-index: 2;
  display: grid;
  width: clamp(2.75rem, 13cqi, 3.75rem);
  aspect-ratio: 1;
  // Half over the art, half over the name plate.
  margin: calc(clamp(2.75rem, 13cqi, 3.75rem) / -2) 0 $spacing-2;
  // Cast in relief like the title: a lit top edge, stacked dark steps below, a soft cast
  // shadow. On this wrapper: a filter on the masked symbol itself would be masked away.
  filter:
    drop-shadow(0 -1px 0 rgba(255, 240, 200, 0.55))
    drop-shadow(0 1px 0 #6b4415)
    drop-shadow(0 1px 0 #4a2d0c)
    drop-shadow(0 1px 0 #2e1b06)
    drop-shadow(0 6px 8px rgba(0, 0, 0, 0.9))
    drop-shadow(0 0 12px rgba(0, 0, 0, 0.6));
}

// Polished gilt with a hard bevel break across the middle, as the title's letters.
.slide__icon {
  background: linear-gradient(
    180deg,
    #fff3d1 0%,
    #f6d28a 24%,
    #e3a654 47%,
    #8f5218 52%,
    #c4843a 66%,
    #f0c27a 82%,
    #8a5520 100%
  );
  -webkit-mask: var(--set-icon) center / contain no-repeat;
  mask: var(--set-icon) center / contain no-repeat;
}

.slide__plate {
  position: relative;
  z-index: 1;
  display: flex;
  // Overlaps the art by a pixel: closes the seam between them.
  margin-top: -1px;
  background: #050404;
  flex-direction: column;
  align-items: center;
  gap: $spacing-1;
  padding: 0 $spacing-4 $spacing-6;
  text-align: center;
  container-type: inline-size;
}

.slide__name {
  margin: 0;
  max-width: 100%;
  font-family: $font-family-display;
  font-size: clamp(1.1rem, 8cqi, 2.1rem);
  font-weight: $font-weight-semibold;
  line-height: 1.1;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  @include cast-gilt-shadow;

  .gilt-line {
    white-space: normal;
  }
}

.slide__meta {
  @include ui-label(0.66rem);
  letter-spacing: 0.2em;
  color: $color-text-muted;
}

.slide__credit {
  color: rgba($color-text-muted, 0.7);
  font-size: 0.68rem;
  font-style: italic;
}

.chooser__controls {
  display: flex;
  align-items: center;
  gap: $spacing-4;
}

.chooser__arrow {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid rgba($color-accent, 0.4);
  background: rgba(5, 4, 4, 0.8);
  color: $color-accent-light;
  font-size: 1.6rem;
  line-height: 1;
  cursor: pointer;
  transition: border-color $transition-fast, color $transition-fast;

  &:hover,
  &:focus-visible {
    border-color: $color-accent;
    color: $color-text;
  }
}

.chooser__count {
  @include ui-label(0.68rem);
  min-width: 4rem;
  color: $color-text-muted;
  text-align: center;
  letter-spacing: 0.24em;
}

@media (prefers-reduced-motion: reduce) {
  .slide,
  .slide__img {
    transition: none;
  }
}
</style>
