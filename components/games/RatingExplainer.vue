<script setup lang="ts">
// A value with its explanation: hovering, focusing or tapping it opens a panel with how
// the value comes about. The panel stays open while the pointer is on it, so it can be read
// and scrolled; Escape, a tap elsewhere or leaving it closes it.
import type { RatingExplanation } from '~/utils/ratingExplanation'

const props = defineProps<{ explanation: RatingExplanation }>()

const trigger = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const open = ref(false)
/** Opened by a tap or click: stays until closed, not just while hovered. */
const pinned = ref(false)
const placed = ref(false)
const position = ref({ top: 0, left: 0 })
const panelId = useId()

const EDGE = 12
const GAP = 8
let hideTimer: ReturnType<typeof setTimeout> | null = null

function cancelHide() {
  if (hideTimer) clearTimeout(hideTimer)
  hideTimer = null
}

function show() {
  cancelHide()
  if (open.value) return
  open.value = true
  placed.value = false
  nextTick(place)
}

function hide() {
  cancelHide()
  open.value = false
  pinned.value = false
}

// A short delay, so the pointer can cross the gap from the value into the panel.
function scheduleHide() {
  if (pinned.value) return
  cancelHide()
  hideTimer = setTimeout(hide, 140)
}

function toggle() {
  if (pinned.value) {
    hide()
    return
  }
  pinned.value = true
  show()
}

// Below the value and right-aligned with it, or above it when there is no room below.
function place() {
  const anchor = trigger.value?.getBoundingClientRect()
  const element = panel.value
  if (!anchor || !element) return
  const { width, height } = element.getBoundingClientRect()
  const left = Math.min(Math.max(anchor.right - width, EDGE), window.innerWidth - width - EDGE)
  const below = anchor.bottom + GAP
  const above = anchor.top - GAP - height
  const top = below + height <= window.innerHeight - EDGE || above < EDGE
    ? Math.max(EDGE, Math.min(below, window.innerHeight - height - EDGE))
    : above
  position.value = { top, left: Math.max(EDGE, left) }
  placed.value = true
}

function onPointerDownOutside(event: PointerEvent) {
  const target = event.target as Node
  if (trigger.value?.contains(target) || panel.value?.contains(target)) return
  hide()
}

function onScroll(event: Event) {
  // Scrolling the panel itself keeps it where it is.
  if (panel.value?.contains(event.target as Node)) return
  place()
}

watch(open, (isOpen) => {
  if (isOpen) {
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', place)
    document.addEventListener('pointerdown', onPointerDownOutside)
  } else {
    window.removeEventListener('scroll', onScroll, true)
    window.removeEventListener('resize', place)
    document.removeEventListener('pointerdown', onPointerDownOutside)
  }
})

// Another game or player: the open panel shows the new figures in place.
watch(() => props.explanation, () => {
  if (open.value) nextTick(place)
})

onBeforeUnmount(() => {
  cancelHide()
  window.removeEventListener('scroll', onScroll, true)
  window.removeEventListener('resize', place)
  document.removeEventListener('pointerdown', onPointerDownOutside)
})
</script>

<template>
  <span
    ref="trigger"
    class="explainer-trigger"
    :class="{ 'explainer-trigger--open': open }"
    role="button"
    tabindex="0"
    :aria-expanded="open"
    :aria-controls="open ? panelId : undefined"
    @mouseenter="show"
    @mouseleave="scheduleHide"
    @focus="show"
    @blur="scheduleHide"
    @click.stop="toggle"
    @keydown.enter.prevent="toggle"
    @keydown.space.prevent="toggle"
    @keydown.esc="hide"
  ><slot /></span>

  <Teleport to="body">
    <div
      v-if="open"
      :id="panelId"
      ref="panel"
      class="explainer"
      :class="{ 'explainer--placed': placed }"
      role="dialog"
      :aria-label="`${explanation.title}: ${explanation.headline}`"
      :style="{ top: `${position.top}px`, left: `${position.left}px` }"
      @mouseenter="cancelHide"
      @mouseleave="scheduleHide"
      @keydown.esc="hide"
    >
      <header class="explainer__head">
        <div class="explainer__heading">
          <span class="explainer__eyebrow">{{ explanation.eyebrow }}</span>
          <strong class="explainer__title">{{ explanation.title }}</strong>
        </div>
        <span class="explainer__headline" :class="explanation.headlineTone && `is-${explanation.headlineTone}`">
          {{ explanation.headline }}
        </span>
      </header>

      <p v-if="explanation.summary" class="explainer__summary">{{ explanation.summary }}</p>

      <section v-for="section in explanation.sections" :key="section.title" class="explainer__section">
        <h4 class="explainer__section-title">{{ section.title }}</h4>
        <p v-if="section.formula" class="explainer__formula">{{ section.formula }}</p>
        <dl v-if="section.rows?.length" class="explainer__rows">
          <div
            v-for="(row, index) in section.rows"
            :key="`${index}-${row.label}`"
            class="explainer__row"
            :class="{ 'explainer__row--total': row.total }"
          >
            <dt class="explainer__label">
              {{ row.label }}
              <span v-if="row.detail" class="explainer__detail">{{ row.detail }}</span>
            </dt>
            <dd class="explainer__value" :class="row.tone && `is-${row.tone}`">{{ row.value }}</dd>
          </div>
        </dl>
        <ul v-if="section.notes?.length" class="explainer__notes">
          <li v-for="note in section.notes" :key="note">{{ note }}</li>
        </ul>
      </section>
    </div>
  </Teleport>
</template>

<style lang="scss" scoped>
.explainer-trigger {
  cursor: help;
  border-radius: 2px;
  text-decoration: underline dotted;
  text-decoration-color: rgba($color-accent, 0.35);
  text-underline-offset: 0.22em;
  transition: text-decoration-color $transition-fast;

  &:hover,
  &--open {
    text-decoration-color: rgba($color-accent-light, 0.85);
  }

  &:focus-visible {
    outline: 1px solid $color-accent;
    outline-offset: 2px;
  }
}

// Frosted glass with a gilt edge, like the standings hovers.
.explainer {
  position: fixed;
  z-index: 10000;
  width: 360px;
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 24px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: $spacing-4;
  visibility: hidden;
  background: linear-gradient(180deg, rgba(14, 12, 10, 0.9), rgba(5, 4, 4, 0.95));
  backdrop-filter: blur(14px) saturate(1.2);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  box-shadow:
    inset 0 1px 0 rgba(255, 240, 214, 0.06),
    0 0 0 1px rgba($color-accent, 0.22),
    0 20px 40px -14px rgba(0, 0, 0, 0.9);
  color: $color-text;
  font-family: $font-family-base;
  text-align: left;
  scrollbar-width: thin;

  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    background: linear-gradient(90deg, $color-accent-dark, $color-accent-light 50%, $color-accent-dark);
  }

  &--placed { visibility: visible; }
}

.explainer__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: $spacing-3;
  padding-bottom: $spacing-2;
  border-bottom: 1px solid rgba($color-accent, 0.18);
}

.explainer__heading {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.explainer__eyebrow {
  @include ui-label(0.58rem);
  letter-spacing: 0.2em;
  color: $color-text-muted;
}

.explainer__title {
  font-family: $font-family-display;
  font-size: 1.05rem;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.04em;
  color: $color-accent;
}

.explainer__headline {
  flex-shrink: 0;
  font-family: $font-family-display;
  font-size: 1.25rem;
  font-weight: $font-weight-semibold;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.explainer__summary {
  margin: $spacing-3 0 0;
  font-size: $font-size-xs;
  line-height: 1.55;
  color: rgba($color-text, 0.85);
}

.explainer__section {
  margin-top: $spacing-3;
  padding-top: $spacing-2;
  border-top: 1px solid rgba($color-accent, 0.12);
}

.explainer__section-title {
  margin: 0 0 $spacing-2;
  @include ui-label(0.6rem);
  letter-spacing: 0.16em;
  color: rgba($color-accent, 0.85);
}

.explainer__formula {
  margin: 0 0 $spacing-2;
  padding: 6px $spacing-2;
  background: rgba(255, 255, 255, 0.03);
  box-shadow: inset 2px 0 0 rgba($color-accent, 0.45);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 0.68rem;
  line-height: 1.5;
  color: rgba($color-text, 0.9);
  overflow-wrap: anywhere;
}

.explainer__rows {
  display: grid;
  gap: 1px;
  margin: 0;
}

.explainer__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: $spacing-3;
  align-items: baseline;
  padding: 3px 0;
  font-size: $font-size-xs;

  &--total {
    margin-top: 3px;
    padding-top: 5px;
    border-top: 1px solid rgba($color-accent, 0.18);

    .explainer__label { color: $color-text; }
    .explainer__value { font-weight: $font-weight-bold; }
  }
}

.explainer__label {
  display: grid;
  gap: 1px;
  min-width: 0;
  color: rgba($color-text-muted, 0.95);
}

.explainer__detail {
  font-size: 0.66rem;
  line-height: 1.4;
  color: rgba($color-text-muted, 0.7);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.explainer__value {
  margin: 0;
  max-width: 180px;
  text-align: right;
  font-weight: $font-weight-semibold;
  font-variant-numeric: tabular-nums;
  color: $color-text;
  overflow-wrap: anywhere;
}

.explainer__notes {
  display: grid;
  gap: 3px;
  margin: $spacing-2 0 0;
  padding-left: 14px;
  font-size: 0.68rem;
  line-height: 1.45;
  color: rgba($color-text-muted, 0.85);
}

.is-positive { color: #72d6a2; }
.is-negative { color: #f18a8a; }
.is-muted { color: $color-text-muted; }
</style>
