<template>
  <!-- Text list in columns, like Moxfield: the hovered card shows large on the left. -->
  <div class="card-list">
    <aside class="card-list__preview" aria-hidden="true">
      <div class="card-list__preview-inner">
        <img
          v-if="previewEntry?.imageUrl"
          :key="previewEntry.imageUrl"
          :src="previewEntry.imageUrl"
          :alt="previewEntry.name"
          class="card-list__preview-img"
          draggable="false"
        />
        <div v-else class="card-list__preview-plate">
          <span>{{ previewEntry?.name ?? 'Hover a card' }}</span>
          <small v-if="previewEntry?.typeLine">{{ previewEntry.typeLine }}</small>
        </div>
        <p v-if="previewEntry" class="card-list__preview-meta">
          <span>{{ previewEntry.setName ?? previewEntry.setCode?.toUpperCase() ?? '' }}</span>
          <span v-if="previewEntry.printing?.collectorNumber">#{{ previewEntry.printing.collectorNumber }}</span>
        </p>
      </div>
    </aside>

    <div
      ref="columnsRef"
      class="card-list__columns"
      @keydown="onListKeydown"
      @focusin="onRowFocus"
      @mouseover="onRowHover"
      @mouseleave="hoverKey = null"
    >
      <section
        v-for="group in visibleGroups"
        :key="group.name"
        class="card-list__group"
        :class="{ 'card-list__group--drop': dropGroup === group.name }"
        @dragover="onDragOver(group.name, $event)"
        @dragleave="onDragLeave(group.name, $event)"
        @drop.prevent="onDrop(group.name)"
      >
        <h3 class="card-list__group-title">
          {{ group.name }}
          <span class="card-list__group-count">({{ groupCount(group) }})</span>
        </h3>
        <p v-if="group.rows.length === 0" class="card-list__drop-hint">
          {{ movable ? 'Drag cards here, or right-click a card to move it' : 'No cards' }}
        </p>
        <ul class="card-list__rows">
          <li
            v-for="row in group.rows"
            :key="row.entry.id"
            class="card-list__row"
            :class="[
              row.decor?.highlight ? `card-list__row--${row.decor.highlight}` : '',
              {
                'card-list__row--missing': row.entry.missing,
                'card-list__row--dragging': dragKey === row.entry.id,
                'card-list__row--selected': row.decor?.selected,
              },
            ]"
            :style="row.decor?.accentColor ? { '--deck-color': row.decor.accentColor } : undefined"
            :data-card-key="row.entry.id"
            data-list-row
            :tabindex="row.entry.id === tabStopKey ? 0 : -1"
            :title="row.decor?.title ?? row.entry.name"
            :draggable="movable ? 'true' : undefined"
            @dragstart="onDragStart(row.entry.id, $event)"
            @dragend="onDragEnd"
          >
            <span class="card-list__qty">{{ quantityLabel(row) }}</span>
            <span class="card-list__name">
              {{ row.entry.name }}
              <span v-if="row.decor?.label" class="card-list__flag">{{ row.decor.label }}</span>
              <span v-if="row.decor?.trade" class="card-list__flag card-list__flag--trade">⇄ {{ row.decor.trade }}</span>
            </span>
            <span v-if="row.decor?.dots?.length" class="card-list__dots">
              <span
                v-for="dot in row.decor.dots"
                :key="dot.label"
                class="card-list__dot"
                :class="{ 'card-list__dot--maybe': dot.maybe }"
                :style="{ '--dot-color': dot.color }"
              />
            </span>
            <span class="card-list__cost">
              <img
                v-for="(symbol, index) in manaCostSymbols(row.entry.manaCost)"
                :key="index"
                :src="manaSymbolUrl(symbol)"
                :alt="`{${symbol}}`"
                class="card-list__symbol"
                draggable="false"
              />
            </span>
            <button
              v-if="removable"
              type="button"
              class="card-list__remove"
              :title="`Remove ${row.entry.name}`"
              :aria-label="`Remove ${row.entry.name}`"
              @click.stop="emit('remove', row.entry.id)"
            >×</button>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { manaCostSymbols, manaSymbolUrl, type CardListGroup, type CardListRow, type CardpoolEntry } from '~/utils/cardpool'

const props = withDefaults(defineProps<{
  groups: CardListGroup[]
  /** The card shown large on the left (the last one hovered). */
  previewEntry?: CardpoolEntry | null
  removable?: boolean
  /** Rows can be dragged from one group to another (a deck's groups). */
  movable?: boolean
  /** Groups shown even without cards (a deck's own groups), so cards can be moved into them. */
  keepEmpty?: string[]
}>(), {
  previewEntry: null,
  removable: false,
  movable: false,
  keepEmpty: () => [],
})

const emit = defineEmits<{
  remove: [key: string]
  /** A row was dropped onto another group. */
  move: [key: string, group: string]
}>()

const visibleGroups = computed(() =>
  props.groups.filter((group) => group.rows.length > 0 || props.keepEmpty.includes(group.name)),
)

// ── Drag a row onto another group ────────────────────────────────────────────

const dragKey = ref<string | null>(null)
const dropGroup = ref<string | null>(null)

function onDragStart(key: string, event: DragEvent) {
  if (!props.movable) return
  dragKey.value = key
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', key)
  }
}

function onDragEnd() {
  dragKey.value = null
  dropGroup.value = null
}

function onDragOver(group: string, event: DragEvent) {
  if (dragKey.value === null) return
  event.preventDefault()
  dropGroup.value = group
}

function onDragLeave(group: string, event: DragEvent) {
  const related = event.relatedTarget as Node | null
  if (related && (event.currentTarget as Node).contains(related)) return
  if (dropGroup.value === group) dropGroup.value = null
}

function onDrop(group: string) {
  const key = dragKey.value
  onDragEnd()
  if (key) emit('move', key, group)
}

// ── Keyboard: Tab to the first card, ↑/↓ through the list ───────────────────

const columnsRef = ref<HTMLElement | null>(null)
/** The row last focused: the list's one Tab stop (roving tabindex). */
const activeKey = ref<string | null>(null)
/** The row under the mouse, so ↑/↓ also start from a hovered card. */
const hoverKey = ref<string | null>(null)

const rowKeys = computed(() => visibleGroups.value.flatMap((group) => group.rows.map((row) => row.entry.id)))
const tabStopKey = computed(() =>
  activeKey.value && rowKeys.value.includes(activeKey.value) ? activeKey.value : rowKeys.value[0] ?? null,
)

function rowElements() {
  return Array.from(columnsRef.value?.querySelectorAll<HTMLElement>('[data-list-row]') ?? [])
}

function focusRow(row: HTMLElement | undefined) {
  if (!row) return
  row.focus({ preventScroll: true })
  row.scrollIntoView({ block: 'nearest' })
}

/** Moves focus `step` rows from the row with `fromKey` (the first row when there is none). */
function moveFrom(fromKey: string | null, step: number) {
  const rows = rowElements()
  if (rows.length === 0) return
  const index = fromKey ? rows.findIndex((row) => row.dataset.cardKey === fromKey) : -1
  if (index === -1) return focusRow(rows[0])
  focusRow(rows[Math.min(Math.max(index + step, 0), rows.length - 1)])
}

function arrowStep(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return 0
  if (event.key === 'ArrowDown') return 1
  if (event.key === 'ArrowUp') return -1
  return 0
}

function onListKeydown(event: KeyboardEvent) {
  const step = arrowStep(event)
  if (!step) return
  const row = (event.target as Element | null)?.closest?.<HTMLElement>('[data-list-row]')
  if (!row) return
  event.preventDefault()
  moveFrom(row.dataset.cardKey ?? null, step)
}

function onRowFocus(event: FocusEvent) {
  const key = (event.target as HTMLElement | null)?.dataset?.cardKey
  if (key && (event.target as HTMLElement).hasAttribute('data-list-row')) activeKey.value = key
}

function onRowHover(event: MouseEvent) {
  const row = (event.target as Element | null)?.closest?.<HTMLElement>('[data-list-row]')
  hoverKey.value = row?.dataset.cardKey ?? null
}

function isTyping(element: Element | null) {
  return !!element && (
    element instanceof HTMLInputElement
    || element instanceof HTMLTextAreaElement
    || element instanceof HTMLSelectElement
    || (element as HTMLElement).isContentEditable
  )
}

// Keys pressed while focus is outside the list: ↑/↓ start from the hovered card,
// Tab jumps to the first card.
function onWindowKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented) return
  const list = columnsRef.value
  if (!list || list.getClientRects().length === 0) return
  const focused = document.activeElement
  if (focused && list.contains(focused)) return
  if (isTyping(focused) || document.querySelector('[aria-modal="true"]')) return

  const step = arrowStep(event)
  if (step && hoverKey.value) {
    event.preventDefault()
    moveFrom(hoverKey.value, step)
    return
  }
  if (event.key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
    const first = rowElements()[0]
    if (!first) return
    event.preventDefault()
    focusRow(first)
  }
}

onMounted(() => window.addEventListener('keydown', onWindowKeydown))
onBeforeUnmount(() => {
  if (import.meta.client) window.removeEventListener('keydown', onWindowKeydown)
})

function rowQuantity(row: CardListRow) {
  return row.quantity ?? row.entry.quantity
}

function quantityLabel(row: CardListRow) {
  return row.entry.unlimited && row.quantity === undefined ? '∞' : rowQuantity(row)
}

function groupCount(group: CardListGroup) {
  return group.rows.reduce((sum, row) => sum + (row.entry.unlimited && row.quantity === undefined ? 0 : rowQuantity(row)), 0)
}
</script>

<style lang="scss" scoped>
$maybe-color: #6fa8d6;
$faulty-color: #e0605a;
$preview-width: 230px;

.card-list {
  --deck-color: #{$color-accent};

  display: grid;
  grid-template-columns: $preview-width minmax(0, 1fr);
  align-items: start;
  gap: $spacing-6;
}

.card-list__preview {
  position: sticky;
  top: calc(var(--cardpool-sticky-top, 66px) + var(--cardpool-toolbar-height, 0px) + #{$spacing-6});
}

.card-list__preview-inner {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
}

.card-list__preview-img,
.card-list__preview-plate {
  width: 100%;
  aspect-ratio: 63 / 88;
  border-radius: 4.5% / 3.2%;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9), 0 18px 40px -16px rgba(0, 0, 0, 0.95);
}

.card-list__preview-plate {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 4px;
  padding: $spacing-4;
  background: $color-bg-elevated;
  color: $color-text-muted;
  font-family: $font-family-ui;

  span {
    color: $color-text;
    font-weight: $font-weight-semibold;
  }

  small {
    font-size: $font-size-xs;
  }
}

.card-list__preview-meta {
  display: flex;
  justify-content: space-between;
  gap: $spacing-2;
  font-size: $font-size-xs;
  color: $color-text-muted;
}

// As many columns as fit; long groups continue in the next column, so every
// column fills instead of one tall group setting the height of all.
.card-list__columns {
  column-width: 250px;
  column-gap: $spacing-6;
  column-fill: balance;
}

.card-list__group {
  margin-bottom: $spacing-4;
  border: 1px dashed transparent;

  &--drop {
    border-color: rgba($color-accent, 0.6);
    background: rgba($color-accent, 0.05);
  }
}

.card-list__drop-hint {
  padding: 6px 8px;
  border: 1px dashed rgba(255, 255, 255, 0.12);
  color: $color-text-muted;
  font-size: $font-size-xs;
  font-style: italic;
  break-inside: avoid;
}

.card-list__group-title {
  // The heading never ends a column on its own.
  break-after: avoid;
  break-inside: avoid;
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-bottom: $spacing-1;
  padding-bottom: 4px;
  border-bottom: 1px solid rgba($color-accent, 0.18);
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  color: $color-text;
}

.card-list__group-count {
  color: $color-text-muted;
  font-weight: normal;
}

.card-list__rows {
  list-style: none;
}

.card-list__row {
  position: relative;
  display: flex;
  align-items: center;
  gap: $spacing-2;
  padding: 3px 6px 3px 8px;
  border-left: 2px solid transparent;
  font-size: $font-size-sm;
  line-height: 1.3;
  cursor: default;
  break-inside: avoid;
  // Keyboard focus (↑/↓): the row stays clear of the sticky header when scrolled to.
  scroll-margin-top: calc(var(--cardpool-sticky-top, 66px) + var(--cardpool-toolbar-height, 0px) + #{$spacing-2});
  scroll-margin-bottom: $spacing-2;

  &[draggable='true'] {
    cursor: grab;
  }

  &--dragging {
    opacity: 0.4;
  }

  // Picked for a trade request.
  &--selected {
    border-left: 2px solid $color-accent-light;
    background: rgba($color-accent, 0.16);

    .card-list__name {
      color: $color-accent-light;
    }

    &:hover {
      background: rgba($color-accent, 0.22);
    }
  }

  &:hover {
    background: rgba(255, 255, 255, 0.05);
  }

  &:focus {
    outline: none;
  }

  &:focus-visible {
    outline: 1px solid rgba($color-accent, 0.7);
    outline-offset: -1px;
    background: rgba(255, 255, 255, 0.07);
  }

  &--in-deck {
    border-left-color: var(--deck-color);
  }

  &--maybe,
  &--reserved {
    border-left: 2px dashed rgba($maybe-color, 0.8);
  }

  &--faulty .card-list__name {
    color: $faulty-color;
  }

  &--missing .card-list__name {
    font-style: italic;
  }
}

.card-list__qty {
  flex: none;
  min-width: 1.4em;
  color: $color-text-muted;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.card-list__name {
  flex: 1 1 auto;
  min-width: 0;
  color: $color-text;
}

.card-list__flag {
  margin-left: 4px;
  padding: 0 4px;
  border: 1px solid rgba($color-accent, 0.35);
  @include ui-label(0.56rem);
  letter-spacing: 0.08em;
  color: var(--deck-color);
  white-space: nowrap;

  .card-list__row--maybe &,
  .card-list__row--reserved & {
    border-color: rgba($maybe-color, 0.5);
    color: $maybe-color;
  }

  .card-list__row--faulty & {
    border-color: rgba($faulty-color, 0.5);
    color: $faulty-color;
  }

  .card-list__row--irregular & {
    border-color: rgba($color-warning, 0.5);
    color: $color-warning;
  }

  &--trade {
    border-color: rgba($color-accent-light, 0.6);
    color: $color-accent-light;
  }
}

.card-list__dots {
  display: inline-flex;
  flex: none;
  gap: 2px;
}

.card-list__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dot-color);

  &--maybe {
    background: transparent;
    border: 1.5px solid var(--dot-color);
  }
}

.card-list__cost {
  display: inline-flex;
  flex: none;
  gap: 1px;
}

.card-list__symbol {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
}

.card-list__remove {
  flex: none;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: $color-text-muted;
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
  opacity: 0;

  .card-list__row:hover &,
  &:focus-visible {
    opacity: 1;
  }

  &:hover {
    background: $faulty-color;
    color: #fff;
  }

  @media (hover: none) {
    opacity: 1;
  }
}

@media (max-width: $breakpoint-md) {
  .card-list {
    grid-template-columns: minmax(0, 1fr);
  }

  .card-list__preview {
    display: none;
  }
}
</style>
