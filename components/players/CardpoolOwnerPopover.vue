<template>
  <Teleport to="body">
    <Transition name="owner-popover">
      <div
        v-if="open"
        ref="popover"
        class="owner-popover"
        role="dialog"
        :aria-label="`Owners of ${title}`"
        :style="{
          left: `${position.x}px`,
          top: `${position.y}px`,
          '--edge-color': owners.length === 1 ? owners[0]!.color : undefined,
        }"
      >
        <p class="owner-popover__title">{{ title }}</p>
        <PlayersCardpoolOwnerList :owners="owners" />
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
// Touch screens: a tap on a card shows whose it is, right beside the finger.
import type { CardOwnerRow } from '~/utils/cardpool'

const props = defineProps<{
  open: boolean
  title: string
  owners: CardOwnerRow[]
  /** Viewport coordinates of the tap. */
  x: number
  y: number
}>()

const emit = defineEmits<{ close: [] }>()

/** Kept free between the tap and the popover, so the finger does not cover it. */
const TAP_GAP = 18
const EDGE_GAP = 8

const popover = ref<HTMLElement | null>(null)
const position = reactive({ x: 0, y: 0 })

// Above the tap, or below it when there is no room; always inside the viewport.
watch(() => [props.open, props.x, props.y, props.title] as const, async ([open]) => {
  if (!open) return
  await nextTick()
  const element = popover.value
  if (!element) return
  // offsetWidth/Height: the size without the opening transition's scale.
  const { offsetWidth: width, offsetHeight: height } = element
  const above = props.y - TAP_GAP - height
  position.x = Math.max(EDGE_GAP, Math.min(props.x - width / 2, window.innerWidth - width - EDGE_GAP))
  position.y = above >= EDGE_GAP
    ? above
    : Math.max(EDGE_GAP, Math.min(props.y + TAP_GAP, window.innerHeight - height - EDGE_GAP))
})

// A tap elsewhere closes it. Taps on cards are left to the page: they move it or close it.
function onPointerDown(event: PointerEvent) {
  const target = event.target as Element | null
  if (!props.open || popover.value?.contains(target) || target?.closest?.('[data-card-key]')) return
  emit('close')
}
function onDismiss() {
  if (props.open) emit('close')
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') onDismiss()
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('keydown', onKeydown)
  window.addEventListener('scroll', onDismiss, true)
  window.addEventListener('resize', onDismiss)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('keydown', onKeydown)
  window.removeEventListener('scroll', onDismiss, true)
  window.removeEventListener('resize', onDismiss)
})
</script>

<style lang="scss" scoped>
.owner-popover {
  --edge-color: #{$color-accent};

  position: fixed;
  z-index: 10000;
  min-width: 150px;
  max-width: min(260px, calc(100vw - 16px));
  padding: 8px 12px 10px;
  border: 1px solid color-mix(in srgb, var(--edge-color) 65%, transparent);
  background: #0e0c0a;
  box-shadow: 0 16px 36px -12px rgba(0, 0, 0, 0.95);
}

.owner-popover__title {
  margin-bottom: 6px;
  overflow: hidden;
  color: $color-text-muted;
  font-family: $font-family-ui;
  font-size: $font-size-xs;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.owner-popover-enter-active,
.owner-popover-leave-active {
  transition: opacity $transition-fast, transform $transition-fast;
}

.owner-popover-enter-from,
.owner-popover-leave-to {
  opacity: 0;
  transform: scale(0.96);
}

@media (prefers-reduced-motion: reduce) {
  .owner-popover-enter-active,
  .owner-popover-leave-active {
    transition: none;
  }
}
</style>
