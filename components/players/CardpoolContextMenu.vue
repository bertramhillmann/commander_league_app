<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="menu"
      class="card-menu"
      role="menu"
      :aria-label="`Actions for ${title}`"
      :style="{ left: `${position.x}px`, top: `${position.y}px` }"
      @keydown="onKeydown"
    >
      <p class="card-menu__title">{{ title }}</p>
      <PlayersCardpoolOwnerList v-if="owners?.length" :owners="owners" class="card-menu__owners" />
      <button
        v-for="item in items"
        :key="item.key"
        type="button"
        role="menuitem"
        class="card-menu__item"
        :class="{ 'card-menu__item--done': item.done, 'card-menu__item--danger': item.danger }"
        :disabled="item.disabled"
        @click="choose(item)"
      >
        <img v-if="item.image" class="card-menu__image" :src="item.image" alt="">
        <span v-else class="card-menu__icon" aria-hidden="true">{{ item.icon }}</span>
        <span class="card-menu__label">
          {{ item.label }}
          <small v-if="item.hint" class="card-menu__hint">{{ item.hint }}</small>
        </span>
      </button>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { CardMenuItem, CardOwnerRow } from '~/utils/cardpool'

const props = defineProps<{
  open: boolean
  title: string
  items: CardMenuItem[]
  /** Players who own the card, listed under its name. */
  owners?: CardOwnerRow[]
  /** Viewport coordinates of the right click. */
  x: number
  y: number
}>()

const emit = defineEmits<{
  select: [key: string]
  close: []
}>()

const menu = ref<HTMLElement | null>(null)
useScrollLock(() => props.open)
const position = reactive({ x: 0, y: 0 })

// Opens at the cursor, kept inside the viewport.
watch(() => [props.open, props.x, props.y] as const, async ([open]) => {
  if (!open) return
  position.x = props.x
  position.y = props.y
  await nextTick()
  const box = menu.value?.getBoundingClientRect()
  if (box) {
    position.x = Math.max(8, Math.min(props.x, window.innerWidth - box.width - 8))
    position.y = Math.max(8, Math.min(props.y, window.innerHeight - box.height - 8))
  }
  menu.value?.querySelector<HTMLButtonElement>('.card-menu__item:not(:disabled)')?.focus()
})

function choose(item: CardMenuItem) {
  if (item.disabled) return
  emit('select', item.key)
  emit('close')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const buttons = [...(menu.value?.querySelectorAll<HTMLButtonElement>('.card-menu__item:not(:disabled)') ?? [])]
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const next = event.key === 'ArrowDown' ? index + 1 : index - 1
  buttons[(next + buttons.length) % buttons.length]?.focus()
}

// Any click elsewhere, scrolling or resizing closes the menu.
function onPointerDown(event: PointerEvent) {
  if (props.open && !menu.value?.contains(event.target as Node)) emit('close')
}
function onDismiss() {
  if (props.open) emit('close')
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('scroll', onDismiss, true)
  window.addEventListener('resize', onDismiss)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  window.removeEventListener('scroll', onDismiss, true)
  window.removeEventListener('resize', onDismiss)
})
</script>

<style lang="scss" scoped>
.card-menu {
  position: fixed;
  z-index: 10000;
  min-width: 220px;
  max-width: 300px;
  padding: 4px;
  border: 1px solid rgba($color-accent, 0.3);
  background: #0e0c0a;
  box-shadow: 0 16px 36px -12px rgba(0, 0, 0, 0.95);
}

.card-menu__title {
  padding: 6px 10px 8px;
  margin-bottom: 4px;
  border-bottom: 1px solid $border-color;
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  color: $color-text;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-menu__owners {
  padding: 4px 10px 8px;
  margin-bottom: 4px;
  border-bottom: 1px solid $border-color;
}

.card-menu__item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  background: transparent;
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;
  text-align: left;
  cursor: pointer;

  &:hover:not(:disabled),
  &:focus-visible {
    outline: none;
    background: rgba($color-accent, 0.1);
    color: #fff;
  }

  &:disabled {
    cursor: default;
    color: $color-text-muted;
  }

  &--done .card-menu__icon {
    color: $color-success;
  }

  // Red instead of the gold highlight, also while hovered or focused.
  &--danger:not(:disabled) {
    &,
    .card-menu__icon {
      color: $color-primary-light;
    }

    &:hover,
    &:focus-visible {
      background: rgba($color-danger, 0.2);
      color: $color-primary-light;
    }
  }
}

.card-menu__icon {
  width: 16px;
  flex: none;
  color: $color-accent;
  text-align: center;
}

// A picture takes the icon's place; it hangs into the row's padding so rows keep their height.
.card-menu__image {
  flex: none;
  width: 26px;
  height: 26px;
  margin: -4px -5px;
  border: 1px solid rgba($color-accent, 0.3);
  border-radius: 3px;
  object-fit: cover;
}

.card-menu__label {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.card-menu__hint {
  font-size: $font-size-xs;
  color: $color-text-muted;
}
</style>
