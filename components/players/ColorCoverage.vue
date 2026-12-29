<template>
  <!-- The colour rule (utils/commanderColors): which colours a player's commanders cover. -->
  <div
    v-if="coverage"
    class="color-coverage"
    :class="[`color-coverage--${coverage.status}`, { 'color-coverage--detailed': detailed }]"
    :aria-label="ariaLabel"
    role="group"
  >
    <template v-if="detailed">
      <span class="color-coverage__label">Colours</span>
      <span class="color-coverage__count">{{ coverage.countedCount }}/5</span>
      <span v-if="coverage.status === 'penalized'" class="color-coverage__badge" :title="penaltyTitle">Colour penalty</span>
      <span v-else-if="coverage.status === 'complete'" class="color-coverage__badge">All colours covered</span>
      <!-- The commanders behind a colour show only on hover (or focus / tap) of its symbol. -->
      <ul class="color-coverage__list">
        <li
          v-for="entry in coverage.colors"
          :key="entry.color"
          class="color-coverage__entry"
          :class="`color-coverage__entry--${entry.state}`"
          tabindex="0"
          @mouseenter="onPointerEnter(entry.color, $event)"
          @mousemove="onPointerMove"
          @mouseleave="hidePopover"
          @focus="onFocus(entry.color, $event)"
          @blur="hidePopover"
        >
          <img :src="manaSymbolUrl(entry.color)" :alt="MAGIC_COLOR_NAMES[entry.color]" class="color-coverage__symbol" :style="symbolStyle" draggable="false" />
        </li>
      </ul>

      <!-- One popover, on the body, that follows the cursor. -->
      <Teleport to="body">
        <span
          v-if="activeEntry"
          ref="popoverEl"
          class="color-coverage__popover"
          role="tooltip"
          :style="{ left: `${popoverPos.left}px`, top: `${popoverPos.top}px` }"
        >
          <span class="color-coverage__popover-title">{{ MAGIC_COLOR_NAMES[activeEntry.color] }}</span>
          <span v-if="activeEntry.excepted" class="color-coverage__popover-empty">counts: exception by an admin</span>
          <template v-if="activeEntry.state === 'missing'">
            <span class="color-coverage__popover-empty">not played yet</span>
          </template>
          <template v-else>
            <span v-for="commander in activeEntry.commanders" :key="commander.name" class="color-coverage__popover-commander">
              {{ commander.name }}<span v-if="commander.excepted" class="color-coverage__games" :aria-label="`${commander.games} games: counts by an admin's exception`">{{ commander.games }}/{{ coverage.minimumGames }} · exception</span><span v-else-if="!commander.counts" class="color-coverage__games" :aria-label="`${commander.games} of ${coverage.minimumGames} games: does not count yet`">{{ commander.games }}/{{ coverage.minimumGames }}</span>
            </span>
          </template>
        </span>
      </Teleport>
    </template>

    <template v-else>
      <img
        v-for="entry in coverage.colors"
        :key="entry.color"
        :src="manaSymbolUrl(entry.color)"
        alt=""
        class="color-coverage__symbol"
        :class="`color-coverage__symbol--${entry.state}`"
        :style="symbolStyle"
        draggable="false"
      />
      <span v-if="coverage.status === 'penalized'" class="color-coverage__badge" :title="penaltyTitle">−MMR</span>
    </template>
  </div>
</template>

<script setup lang="ts">
import { manaSymbolUrl } from '~/utils/cardpool'
import { MAGIC_COLOR_NAMES, type MagicColor, type PlayerColorCoverage } from '~/utils/commanderColors'

const props = withDefaults(defineProps<{
  coverage?: PlayerColorCoverage | null
  /** Pixel size of a mana symbol. */
  size?: number
  /** A labelled list with the commanders behind every colour (player page). */
  detailed?: boolean
}>(), { coverage: null, size: 16, detailed: false })

const symbolStyle = computed(() => ({ width: `${props.size}px`, height: `${props.size}px` }))
const ariaLabel = computed(() => {
  const coverage = props.coverage
  if (!coverage) return undefined
  const missing = coverage.missing.map((color) => MAGIC_COLOR_NAMES[color]).join(', ')
  return `${coverage.countedCount} of 5 colours covered${missing ? `; missing ${missing}` : ''}`
})

const penaltyTitle = computed(() => {
  const missing = props.coverage?.missing.length ?? 0
  return missing === 1
    ? 'A colour is missing: the lowest counted commander counts 0 MMR in the rating'
    : `${missing} colours are missing: the ${missing} lowest counted commanders count 0 MMR in the rating`
})

// ── Popover (detailed only): follows the cursor, flips at the viewport edges ──

const POPOVER_OFFSET = 14
const VIEWPORT_MARGIN = 8

const activeColor = ref<MagicColor | null>(null)
const activeEntry = computed(() => props.coverage?.colors.find((entry) => entry.color === activeColor.value) ?? null)
const popoverEl = ref<HTMLElement | null>(null)
const popoverPos = ref({ left: 0, top: 0 })
let anchor = { x: 0, y: 0 }

function placePopover() {
  const width = popoverEl.value?.offsetWidth ?? 220
  const height = popoverEl.value?.offsetHeight ?? 80
  let left = anchor.x + POPOVER_OFFSET
  let top = anchor.y + POPOVER_OFFSET
  if (left + width > window.innerWidth - VIEWPORT_MARGIN) left = anchor.x - POPOVER_OFFSET - width
  if (top + height > window.innerHeight - VIEWPORT_MARGIN) top = anchor.y - POPOVER_OFFSET - height
  popoverPos.value = { left: Math.max(VIEWPORT_MARGIN, left), top: Math.max(VIEWPORT_MARGIN, top) }
}

function showPopover(color: MagicColor, x: number, y: number) {
  anchor = { x, y }
  activeColor.value = color
  placePopover()
  // Re-place once the popover has rendered and its real size is known.
  nextTick(placePopover)
}

function onPointerEnter(color: MagicColor, event: MouseEvent) {
  showPopover(color, event.clientX, event.clientY)
}

function onPointerMove(event: MouseEvent) {
  if (!activeColor.value) return
  anchor = { x: event.clientX, y: event.clientY }
  placePopover()
}

// Keyboard focus (or a tap) anchors at the symbol; a click keeps the cursor anchor.
function onFocus(color: MagicColor, event: FocusEvent) {
  if (activeColor.value === color) return
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  showPopover(color, rect.left + rect.width / 2, rect.top + rect.height / 2)
}

function hidePopover() {
  activeColor.value = null
}

// A fixed popover would drift from its symbol while the page scrolls.
function onScroll() {
  if (activeColor.value) hidePopover()
}

onMounted(() => {
  if (props.detailed) window.addEventListener('scroll', onScroll, { passive: true, capture: true })
})
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll, { capture: true }))
</script>

<style lang="scss" scoped>
.color-coverage {
  display: inline-flex;
  align-items: center;
  gap: 3px;

  &__symbol {
    flex: none;
    border-radius: 50%;
    transition: opacity $transition-base, filter $transition-base;

    // Played, but only on commanders still short of the minimum games.
    &--pending {
      opacity: 0.55;
      box-shadow: 0 0 0 1px rgba($color-warning, 0.9);
    }

    &--missing {
      opacity: 0.18;
      filter: grayscale(1);
    }
  }

  &__badge {
    margin-left: $spacing-1;
    padding: 0 $spacing-1;
    border: 1px solid currentColor;
    font-size: 0.62rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    line-height: 1.5;
  }

  &--penalized &__badge {
    color: $color-alert;
  }

  &--complete &__badge {
    color: $color-success;
  }

  // ── Player page ────────────────────────────────────────────────────────────

  // A compact, right-aligned row, underlined only as wide as its content.
  &--detailed {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: $spacing-2 $spacing-3;
    width: fit-content;
    max-width: 100%;
    margin-left: auto;
    padding-bottom: $spacing-1;
    border-bottom: 2px solid rgba($color-accent, 0.6);
  }

  // Not enough colours (yet, or for good): red. All five covered: green.
  &--detailed#{&}--open,
  &--detailed#{&}--penalized {
    border-bottom-color: $color-alert;

    .color-coverage__count {
      color: $color-alert;
    }
  }

  &--detailed#{&}--complete {
    border-bottom-color: $color-success;

    .color-coverage__count {
      color: $color-success;
    }
  }

  &--detailed &__badge {
    margin-left: 0;
  }

  &__label {
    font-size: $font-size-sm;
    font-weight: 600;
    color: $color-text;
  }

  &__count {
    font-size: $font-size-sm;
    color: $color-accent;
    font-variant-numeric: tabular-nums;
  }

  &__list {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-2;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__entry {
    position: relative;
    display: flex;
    border-radius: 50%;
    font-size: $font-size-xs;
    color: $color-text;
    cursor: help;
    outline: none;

    &:focus-visible .color-coverage__symbol {
      box-shadow: 0 0 0 2px rgba($color-accent, 0.9);
    }

    &--pending .color-coverage__symbol {
      opacity: 0.55;
      box-shadow: 0 0 0 1px rgba($color-warning, 0.9);
    }

    &--missing {
      color: $color-text-muted;

      .color-coverage__symbol {
        opacity: 0.18;
        filter: grayscale(1);
      }
    }
  }

  // Teleported to the body and placed at the cursor (see placePopover).
  &__popover {
    position: fixed;
    z-index: 9999;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: max-content;
    max-width: 16rem;
    padding: $spacing-2 $spacing-3;
    border: 1px solid rgba($color-accent, 0.35);
    background: $color-bg-elevated;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
    font-size: $font-size-xs;
    color: $color-text;
    line-height: 1.35;
    pointer-events: none;
    animation: color-coverage-popover-in $transition-fast;
  }

  &__popover-title {
    font-weight: 600;
    color: $color-accent;
  }

  &__popover-empty {
    color: $color-text-muted;
  }

  &__games {
    margin-left: 0.3em;
    color: $color-warning;
    font-variant-numeric: tabular-nums;
  }
}

@keyframes color-coverage-popover-in {
  from {
    opacity: 0;
  }
}
</style>
