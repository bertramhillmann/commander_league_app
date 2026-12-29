<template>
  <!-- Speech bubble next to a game's length; its comments show on hover, focus or tap. -->
  <button
    ref="button"
    type="button"
    class="game-comments-btn"
    :class="{ 'game-comments-btn--open': open }"
    :aria-expanded="open"
    :aria-label="`${comments.length} comment${comments.length === 1 ? '' : 's'}`"
    @mouseenter="show"
    @mousemove="show"
    @mouseleave="hideSoon"
    @focus="show"
    @blur="onBlur"
    @click="onClick"
    @keydown.esc="hide"
  >
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path d="M2 3h12v8H7.5L4.5 13.5V11H2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
    </svg>
    <span v-if="comments.length > 1">{{ comments.length }}</span>
  </button>

  <Teleport to="body">
    <div
      v-if="open"
      ref="panel"
      class="game-comments"
      data-game-comments
      role="note"
      :style="{ top: `${position.y}px`, left: `${position.x}px` }"
      @mouseenter="show"
      @mouseleave="hideSoon"
    >
      <figure v-for="(comment, index) in comments" :key="index" class="game-comments__entry">
        <blockquote><GamesGameCommentText :text="comment.text" :players="players" /></blockquote>
        <figcaption>{{ displayName(comment.author) }}</figcaption>
      </figure>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { GameComment } from '~/utils/gameComments'

defineProps<{
  comments: GameComment[]
  /** Internal names of the game's players. */
  players: string[]
}>()

const { displayName } = usePlayerNames()

const button = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const open = ref(false)
const position = reactive({ x: 0, y: 0 })
let hideTimer: ReturnType<typeof setTimeout> | undefined

const MARGIN = 8

/** Below the bubble; above it where the window ends. */
function place() {
  const rect = button.value?.getBoundingClientRect()
  const box = panel.value
  if (!rect || !box) return
  position.x = Math.max(MARGIN, Math.min(rect.left - 12, window.innerWidth - box.offsetWidth - MARGIN))
  const below = rect.bottom + 6
  position.y = below + box.offsetHeight + MARGIN <= window.innerHeight ? below : Math.max(MARGIN, rect.top - box.offsetHeight - 6)
}

function show() {
  clearTimeout(hideTimer)
  if (open.value) return
  open.value = true
  void nextTick(place)
}

function hide() {
  clearTimeout(hideTimer)
  open.value = false
}

/** Leaves time to move from the bubble into the panel, to hover the cards in it. */
function hideSoon() {
  clearTimeout(hideTimer)
  hideTimer = setTimeout(hide, 180)
}

// Focus may move on to a card in the panel.
function onBlur(event: FocusEvent) {
  if (!panel.value?.contains(event.relatedTarget as Node | null)) hideSoon()
}

// A tap: some phones neither focus nor hover a button (Safari).
function onClick() {
  show()
}

function onOutsidePointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (!panel.value?.contains(target) && !button.value?.contains(target)) hide()
}

// The page moves under the fixed panel: close it rather than leave it hanging.
watch(open, (isOpen) => {
  if (isOpen) {
    document.addEventListener('pointerdown', onOutsidePointerDown, true)
    window.addEventListener('scroll', hide, { passive: true })
  } else {
    document.removeEventListener('pointerdown', onOutsidePointerDown, true)
    window.removeEventListener('scroll', hide)
  }
})
onBeforeUnmount(hide)
onUnmounted(() => {
  document.removeEventListener('pointerdown', onOutsidePointerDown, true)
  window.removeEventListener('scroll', hide)
})
</script>

<style lang="scss" scoped>
.game-comments-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 5px;
  border: 1px solid rgba($color-accent, 0.35);
  border-radius: $border-radius-md;
  background: transparent;
  color: $color-accent;
  font-family: $font-family-ui;
  font-size: $font-size-xs;
  cursor: var(--cursor-pointer, pointer);
  transition: border-color $transition-fast, color $transition-fast;

  &:hover,
  &:focus-visible,
  &--open {
    border-color: $color-accent;
    color: $color-accent-light;
  }
}

.game-comments {
  position: fixed;
  // Above the game popup (GameModal, 9000).
  z-index: 9100;
  display: grid;
  gap: $spacing-3;
  width: max-content;
  max-width: min(24rem, calc(100vw - 16px));
  max-height: 60vh;
  padding: $spacing-3 $spacing-4;
  overflow-y: auto;
  border: 1px solid rgba($color-accent, 0.45);
  background: rgba(10, 9, 8, 0.98);
  box-shadow: 0 18px 44px -12px rgba(0, 0, 0, 0.95);
}

.game-comments__entry {
  margin: 0;

  blockquote {
    margin: 0;
    color: $color-text;
    font-size: $font-size-sm;
    line-height: 1.55;
  }

  figcaption {
    margin-top: 4px;
    @include ui-label(0.6rem);
    color: $color-text-muted;

    &::before { content: '— '; }
  }

  & + & {
    padding-top: $spacing-3;
    border-top: 1px solid rgba($color-accent, 0.18);
  }
}
</style>
