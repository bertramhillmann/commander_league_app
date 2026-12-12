import { onBeforeUnmount, toValue, watch, type MaybeRefOrGetter } from 'vue'

// Several popups can be open at once (a trade dialog over a drawer, say): the page
// unlocks only when the last of them closes.
let lockCount = 0
let savedOverflow = ''
let savedPaddingRight = ''

function lock() {
  lockCount += 1
  if (lockCount > 1) return
  const root = document.documentElement
  // The scrollbar disappears with overflow hidden: pad by its width so the page
  // does not jump sideways.
  const scrollbarWidth = window.innerWidth - root.clientWidth
  savedOverflow = root.style.overflow
  savedPaddingRight = root.style.paddingRight
  root.style.overflow = 'hidden'
  if (scrollbarWidth > 0) root.style.paddingRight = `${scrollbarWidth}px`
}

function unlock() {
  if (lockCount === 0) return
  lockCount -= 1
  if (lockCount > 0) return
  const root = document.documentElement
  root.style.overflow = savedOverflow
  root.style.paddingRight = savedPaddingRight
}

/** Stops the page behind a popup from scrolling while `active` is true. */
export function useScrollLock(active: MaybeRefOrGetter<boolean>) {
  if (!import.meta.client) return
  let held = false

  const set = (next: boolean) => {
    if (next === held) return
    held = next
    if (next) lock()
    else unlock()
  }

  watch(() => Boolean(toValue(active)), set, { immediate: true })
  onBeforeUnmount(() => set(false))
}
