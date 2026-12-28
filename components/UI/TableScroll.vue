<template>
  <div class="table-scroll" :class="{ 'table-scroll--start': moreStart, 'table-scroll--end': moreEnd }">
    <!-- Focusable only while there is something to scroll to, for the arrow keys. -->
    <div
      ref="viewport"
      class="table-scroll__viewport"
      :role="label ? 'region' : undefined"
      :aria-label="label"
      :tabindex="moreStart || moreEnd ? 0 : undefined"
      @scroll.passive="update"
    >
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
// The box around a wide table: the table scrolls inside it, never the page, and
// an edge with more columns behind it is shaded. Give the column that names the
// row table-sticky-cell (variables.scss) to keep it in view meanwhile.
defineProps<{ label?: string }>()

const viewport = ref<HTMLElement | null>(null)
const moreStart = ref(false)
const moreEnd = ref(false)

function update() {
  const el = viewport.value
  if (!el) return
  // A pixel of slack: scroll positions are fractional on zoomed and hi-dpi screens.
  moreStart.value = el.scrollLeft > 1
  moreEnd.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}

let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(update)
  if (!viewport.value) return
  observer.observe(viewport.value)
  // The table itself: its width changes with the rows and with late fonts.
  for (const child of viewport.value.children) observer.observe(child)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<style lang="scss" scoped>
.table-scroll {
  position: relative;
  background: $color-bg-card;
  box-shadow: $shadow-lg;

  &::after {
    content: '';
    position: absolute;
    inset: 0 0 0 auto;
    z-index: 2;
    width: 2.25rem;
    background: linear-gradient(270deg, rgba(0, 0, 0, 0.85), transparent);
    opacity: 0;
    pointer-events: none;
    transition: opacity $transition-base;
  }

  &--end::after {
    opacity: 1;
  }

  &__viewport {
    overflow-x: auto;
    // A swipe that reaches the end must not turn into the browser's "back".
    overscroll-behavior-x: contain;

    &:focus-visible {
      outline-offset: -1px;
    }
  }
}
</style>
