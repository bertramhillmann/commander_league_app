<template>
  <ul ref="root" :style="spacer">
    <template v-if="$slots.actions">
      <PlayersCardpoolCardTile v-for="entry in shown" :key="entry.id" :entry="entry" v-bind="decorations.get(entry.id)" :draggable="dragCards ? 'true' : undefined">
        <template #actions><slot name="actions" :entry="entry" /></template>
      </PlayersCardpoolCardTile>
    </template>
    <template v-else>
      <PlayersCardpoolCardTile v-for="entry in shown" :key="entry.id" :entry="entry" v-bind="decorations.get(entry.id)" :draggable="dragCards ? 'true' : undefined" />
    </template>
  </ul>
</template>

<script setup lang="ts">
// Card tiles in a grid, only the rows near the screen: a cardpool can hold well
// over a thousand cards, and that many tiles (images, stacks, badges) make every
// scroll and every change slow. Padding stands in for the rows left out, so the
// page keeps its full height. The parent's class sets the columns and the gap.
// A component of its own, so the panel re-rendering (a hover, the toolbar) does
// not touch the tiles.
import type { Ref } from 'vue'
import type { CardpoolEntry, CardTileDecor } from '~/utils/cardpool'

const props = defineProps<{
  cards: CardpoolEntry[]
  /** Highlight, label, tooltip and dots of a tile. Pass a stable function, not an inline one. */
  decorate: (entry: CardpoolEntry) => CardTileDecor
  /** Tiles can be dragged (deck building); the parent handles the drag events. */
  dragCards?: boolean
}>()

defineSlots<{ actions?: (scope: { entry: CardpoolEntry }) => any }>()

/** Height of a tile over its width; the same as .card-tile's aspect-ratio. */
const TILE_RATIO = 88 / 63
/** Rows are kept this far above and below the screen, so their images load before they show. */
const OVERSCAN_PX = 1000
/** Rendered before the grid is measured (and on the server). */
const INITIAL_CARDS = 48

const root = ref<HTMLElement | null>(null)
/** Columns, and the distance from one row to the next; null until measured. */
const layout = shallowRef<{ columns: number, rowStep: number } | null>(null)
const firstRow = ref(0)
const lastRow = ref(0)

const decorations = computed(() => new Map(props.cards.map((entry) => [entry.id, props.decorate(entry)])))

const visible = computed(() => {
  if (!layout.value) return { start: 0, end: INITIAL_CARDS, before: 0, after: 0 }
  const { columns, rowStep } = layout.value
  const rows = Math.ceil(props.cards.length / columns)
  // A filter can leave fewer rows than the ones last scrolled to.
  const last = Math.min(lastRow.value, rows - 1)
  const first = Math.max(0, Math.min(firstRow.value, last))
  return {
    start: first * columns,
    end: (last + 1) * columns,
    before: first * rowStep,
    after: Math.max(0, rows - 1 - last) * rowStep,
  }
})
const shown = computed(() => props.cards.slice(visible.value.start, visible.value.end))
const spacer = computed(() => ({
  paddingTop: `${visible.value.before}px`,
  paddingBottom: `${visible.value.after}px`,
}))

let measuredWidth = -1
let frame = 0
let observer: ResizeObserver | null = null

function measure() {
  const element = root.value
  if (!element || element.clientWidth === measuredWidth) return
  const style = getComputedStyle(element)
  const columns = style.gridTemplateColumns.split(' ').map(parseFloat).filter((width) => width > 0)
  if (!columns.length) return
  measuredWidth = element.clientWidth
  layout.value = { columns: columns.length, rowStep: columns[0]! * TILE_RATIO + (parseFloat(style.rowGap) || 0) }
}

function update() {
  frame = 0
  const element = root.value
  if (!element || !layout.value) return
  const top = -element.getBoundingClientRect().top
  const { rowStep } = layout.value
  firstRow.value = Math.max(0, Math.floor((top - OVERSCAN_PX) / rowStep))
  lastRow.value = Math.max(0, Math.floor((top + window.innerHeight + OVERSCAN_PX) / rowStep))
}

function scheduleUpdate() {
  if (!frame) frame = requestAnimationFrame(update)
}

// A new filter or sorting can move the grid itself (the bars above it change).
watch(() => props.cards, scheduleUpdate, { flush: 'post' })

// The card size of the filter bar changes the columns, not the grid's width: measure again,
// and keep the card at the top of the screen there (the rows above it got taller or shorter).
const cardScale = inject<Ref<number> | null>('cardpool-card-scale', null)
watch(() => cardScale?.value, () => {
  const element = root.value
  const before = layout.value
  if (!element || !before) return
  const top = -element.getBoundingClientRect().top
  const row = Math.floor(Math.max(0, top) / before.rowStep)
  const intoRow = (Math.max(0, top) - row * before.rowStep) / before.rowStep
  measuredWidth = -1
  measure()
  const after = layout.value
  if (top > 0 && after && after !== before) {
    const newRow = Math.floor((row * before.columns) / after.columns)
    window.scrollBy({ top: (newRow + intoRow) * after.rowStep - top, behavior: 'instant' })
  }
  update()
}, { flush: 'post' })

onMounted(() => {
  measure()
  update()
  window.addEventListener('scroll', scheduleUpdate, { passive: true })
  window.addEventListener('resize', scheduleUpdate, { passive: true })
  observer = new ResizeObserver(() => {
    measure()
    update()
  })
  if (root.value) observer.observe(root.value)
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', scheduleUpdate)
  window.removeEventListener('resize', scheduleUpdate)
  cancelAnimationFrame(frame)
  observer?.disconnect()
})
</script>
