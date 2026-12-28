import { onBeforeUnmount, toValue, watch, type MaybeRefOrGetter } from 'vue'

// Several popups can be open at once (a trade dialog over a drawer, say): the page
// unlocks only when the last of them closes.
let lockCount = 0
let savedOverflow = ''
let savedPaddingRight = ''
let savedOverscroll = ''

// ── Touch guard ──────────────────────────────────────────────────────────────
// overflow: hidden on <html> stops the wheel and the scrollbar, but mobile browsers
// can still drag the page behind a popup (and chain into it from a scrolled-out
// list). While locked, a touch drag goes through only where an element inside the
// popup can still scroll that way.

let startX = 0
let startY = 0
let lastX = 0
let lastY = 0

function onTouchStart(event: TouchEvent) {
  const touch = event.touches[0]
  if (!touch) return
  startX = lastX = touch.clientX
  startY = lastY = touch.clientY
}

function isScrollable(overflow: string) {
  return overflow === 'auto' || overflow === 'scroll'
}

/** Can an element between the target and the page scroll further in this direction? */
function canScroll(target: EventTarget | null, vertical: boolean, delta: number) {
  let el: Element | null = target instanceof Element ? target : (target as Node | null)?.parentElement ?? null
  while (el && el !== document.body && el !== document.documentElement) {
    const style = getComputedStyle(el)
    if (vertical && isScrollable(style.overflowY)) {
      const max = el.scrollHeight - el.clientHeight
      // Finger moving down (delta > 0) scrolls towards the top.
      if (max > 1 && (delta > 0 ? el.scrollTop > 0 : el.scrollTop < max - 1)) return true
    } else if (!vertical && isScrollable(style.overflowX)) {
      const max = el.scrollWidth - el.clientWidth
      if (max > 1 && (delta > 0 ? el.scrollLeft > 0 : el.scrollLeft < max - 1)) return true
    }
    el = el.parentElement
  }
  return false
}

function onTouchMove(event: TouchEvent) {
  // Pinch zoom stays available.
  if (event.touches.length > 1) return
  const touch = event.touches[0]
  if (!touch) return
  const target = event.target as Element | null
  // Sliders, text fields and opted-out widgets handle their own drags.
  if (target?.closest?.('input, textarea, select, [data-scroll-lock-ignore]')) return

  const vertical = Math.abs(touch.clientY - startY) >= Math.abs(touch.clientX - startX)
  const delta = vertical ? touch.clientY - lastY : touch.clientX - lastX
  lastX = touch.clientX
  lastY = touch.clientY
  if (delta === 0) return
  if (!canScroll(target, vertical, delta) && event.cancelable) event.preventDefault()
}

function lock() {
  lockCount += 1
  if (lockCount > 1) return
  const root = document.documentElement
  // The scrollbar disappears with overflow hidden: pad by its width so the page
  // does not jump sideways.
  const scrollbarWidth = window.innerWidth - root.clientWidth
  savedOverflow = root.style.overflow
  savedPaddingRight = root.style.paddingRight
  savedOverscroll = root.style.overscrollBehavior
  root.style.overflow = 'hidden'
  root.style.overscrollBehavior = 'none'
  if (scrollbarWidth > 0) root.style.paddingRight = `${scrollbarWidth}px`
  document.addEventListener('touchstart', onTouchStart, { passive: true })
  document.addEventListener('touchmove', onTouchMove, { passive: false })
}

function unlock() {
  if (lockCount === 0) return
  lockCount -= 1
  if (lockCount > 0) return
  const root = document.documentElement
  root.style.overflow = savedOverflow
  root.style.paddingRight = savedPaddingRight
  root.style.overscrollBehavior = savedOverscroll
  document.removeEventListener('touchstart', onTouchStart)
  document.removeEventListener('touchmove', onTouchMove)
}

/** Stops the page behind a popup or menu from scrolling while `active` is true. */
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
