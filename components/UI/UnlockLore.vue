<template>
  <!-- Alt over an unlocked player icon, anywhere: how that icon was found (utils/unlocks `how`). -->
  <Teleport to="body">
    <Transition name="unlock-lore">
      <aside v-if="lore" ref="card" class="unlock-lore" role="tooltip" :style="position">
        <span class="unlock-lore__corner unlock-lore__corner--tl" aria-hidden="true" />
        <span class="unlock-lore__corner unlock-lore__corner--br" aria-hidden="true" />
        <p class="unlock-lore__eyebrow">Unlock #{{ lore.number }}</p>
        <p class="unlock-lore__title">{{ lore.label }}</p>
        <p v-if="lore.how" class="unlock-lore__how">{{ lore.how }}</p>
      </aside>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { UNLOCK_IDS, unlockNumber, type UnlockId } from '~/utils/unlocks'
import { iconUrl } from '~/composables/usePlayerIcons'
import { loadUnlockTexts, unlockHow, unlockLabel } from '~/composables/unlocks/useUnlockTexts'

// Each icon picture → its unlock. Every player picture is an <img> with one of these urls (usePlayerIcons).
const unlockBySrc = new Map<string, UnlockId>()
for (const id of UNLOCK_IDS) {
  const url = iconUrl(id)
  if (url) unlockBySrc.set(url, id)
}

const { icons } = usePlayerIcons()
const { found } = useUnlocks()
const route = useRoute()

/** Only icons somebody has found (or a player shows). Tom's row shows his icon before anyone befriends him. */
function isFound(id: UnlockId) {
  return found.value.includes(id) || Object.values(icons.value).includes(id)
}

const lore = ref<{ id: UnlockId, number: number, label: string, how: string } | null>(null)
const card = ref<HTMLElement | null>(null)
const position = ref<Record<string, string>>({})
let anchor: HTMLImageElement | null = null
let pointer: { x: number, y: number } | null = null

/** The unlock icon under the pointer, if any. A portrait's frame may lie over its picture. */
function iconAt(x: number, y: number) {
  for (const element of document.elementsFromPoint(x, y)) {
    const img = element instanceof HTMLImageElement
      ? element
      : element.closest('.player-portrait')?.querySelector('img') ?? null
    const id = img && unlockBySrc.get(img.getAttribute('src') ?? '')
    if (img && id) return { img, id }
  }
  return null
}

function hide() {
  lore.value = null
  anchor = null
}

async function show(img: HTMLImageElement, id: UnlockId) {
  anchor = img
  void loadUnlockTexts()
  lore.value = { id, number: unlockNumber(id), label: unlockLabel(id), how: unlockHow(id) }
  position.value = { visibility: 'hidden' }
  await nextTick()
  place()
}

// Beside the cursor, below and to the right of it like a tooltip; flipped to the left or above
// where the window ends, and kept inside it. Follows the cursor while it stays on the icon.
function place() {
  if (!pointer || !card.value) return
  const OFFSET_X = 16
  const OFFSET_Y = 20
  const MARGIN = 8
  const { width, height } = card.value.getBoundingClientRect()
  let left = pointer.x + OFFSET_X
  if (left + width > window.innerWidth - MARGIN) left = pointer.x - OFFSET_X - width
  let top = pointer.y + OFFSET_Y
  if (top + height > window.innerHeight - MARGIN) top = pointer.y - OFFSET_Y / 2 - height
  left = Math.min(Math.max(MARGIN, left), window.innerWidth - width - MARGIN)
  top = Math.min(Math.max(MARGIN, top), window.innerHeight - height - MARGIN)
  position.value = { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` }
}

function onPointerMove(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  pointer = { x: event.clientX, y: event.clientY }
  if (!anchor) return
  const box = anchor.getBoundingClientRect()
  const inside = pointer.x >= box.left && pointer.x <= box.right && pointer.y >= box.top && pointer.y <= box.bottom
  if (!inside || !anchor.isConnected) hide()
  else place()
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && lore.value) return hide()
  if (event.key !== 'Alt' || event.repeat || !pointer) return
  const found = iconAt(pointer.x, pointer.y)
  if (!found || !isFound(found.id)) return
  // Alt again on the same icon puts the card away.
  if (lore.value && anchor === found.img) return hide()
  event.preventDefault()
  void show(found.img, found.id)
}

// Letting go of Alt must not open the browser's menu bar while the card is up.
function onKeyup(event: KeyboardEvent) {
  if (event.key === 'Alt' && lore.value) event.preventDefault()
}

watch(() => route.fullPath, hide)

onMounted(() => {
  // Edited titles and subtitles (/admin/unlocks); again on the first hover if signed in only later.
  void loadUnlockTexts()
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('keyup', onKeyup)
  window.addEventListener('scroll', hide, { capture: true, passive: true })
  window.addEventListener('resize', hide)
  window.addEventListener('blur', hide)
})

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('keyup', onKeyup)
  window.removeEventListener('scroll', hide, { capture: true })
  window.removeEventListener('resize', hide)
  window.removeEventListener('blur', hide)
})
</script>

<style lang="scss" scoped>
// The standard modal's lettering (AdminDialog: gold eyebrow, gold title, muted note) on a small framed plate.
.unlock-lore {
  position: fixed;
  z-index: 10200; // above dialogs, the icon picker included
  width: min(20rem, calc(100vw - 16px));
  padding: $spacing-4 $spacing-6;
  border: 1px solid rgba($color-accent, 0.35);
  background:
    radial-gradient(120% 70% at 50% 0%, rgba($color-accent, 0.12), transparent 70%),
    linear-gradient(180deg, #17130e, #0a0908);
  box-shadow:
    0 1rem 2.5rem rgba(0, 0, 0, 0.75),
    inset 0 0 0 3px rgba(10, 9, 8, 0.9),
    inset 0 0 0 4px rgba($color-accent, 0.12);
  color: $color-text;
  text-align: center;
  pointer-events: none;
}

.unlock-lore__corner {
  position: absolute;
  width: 12px;
  height: 12px;
  border: 0 solid rgba($color-accent, 0.7);

  &--tl { top: 5px; left: 5px; border-top-width: 1px; border-left-width: 1px; }
  &--br { right: 5px; bottom: 5px; border-right-width: 1px; border-bottom-width: 1px; }
}

.unlock-lore__eyebrow {
  margin: 0 0 $spacing-1;
  @include ui-label(0.62rem);
  letter-spacing: 0.3em;
  color: $color-accent;
}

.unlock-lore__title {
  margin: 0;
  font-family: $font-family-ui;
  font-size: $font-size-lg;
  font-weight: $font-weight-bold;
  letter-spacing: 0.04em;
  line-height: 1.25;
  color: $color-accent;
  text-transform: uppercase;
  overflow-wrap: anywhere;
}

.unlock-lore__how {
  margin: $spacing-2 0 0;
  font-size: $font-size-sm;
  line-height: 1.5;
  color: $color-text-muted;
}

.unlock-lore-enter-active,
.unlock-lore-leave-active {
  transition: opacity $transition-fast, transform $transition-fast;
}

.unlock-lore-enter-from,
.unlock-lore-leave-to {
  opacity: 0;
  transform: translateY(4px);
}

@media (prefers-reduced-motion: reduce) {
  .unlock-lore-enter-active,
  .unlock-lore-leave-active {
    transition: opacity $transition-fast;
  }

  .unlock-lore-enter-from,
  .unlock-lore-leave-to {
    transform: none;
  }
}
</style>
