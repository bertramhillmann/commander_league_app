import type { Directive } from 'vue'

type PanelPlace = { left?: number, top?: number, height?: number, width?: number }

const STORAGE_KEY = 'lcl-table-panels'
let places: Record<string, PanelPlace> | undefined

function load(): Record<string, PanelPlace> {
  if (places) return places
  try {
    places = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {}
  }
  catch {
    places = {}
  }
  return places!
}

function save(key: string, place: PanelPlace) {
  const all = load()
  all[key] = { ...all[key], ...place }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
  }
  catch { /* storage full or blocked: the place is still kept for this visit */ }
}

// Positions are relative to the popup's containing block: the viewport for fixed popups.
function parentOffset(element: HTMLElement) {
  if (getComputedStyle(element).position === 'fixed') return { left: 0, top: 0 }
  return (element.offsetParent ?? document.body).getBoundingClientRect()
}

// Keep at least the header on screen.
function clampLeft(left: number, width: number) {
  return Math.min(window.innerWidth - 60, Math.max(60 - width, left))
}
function clampTop(top: number) {
  return Math.min(window.innerHeight - 30, Math.max(0, top))
}

// .inside popups stay whole on screen, below the page's top bar, which would cover their header.
function clampInside(left: number, top: number, rect: DOMRect) {
  const bar = document.querySelector('[data-top-bar]')?.getBoundingClientRect().bottom ?? 0
  return {
    left: Math.max(0, Math.min(document.documentElement.clientWidth - rect.width, left)),
    top: Math.max(0, bar, Math.min(window.innerHeight - rect.height, top)),
  }
}

function place(element: HTMLElement, left: number, top: number) {
  const parent = parentOffset(element)
  element.style.right = 'auto'
  element.style.bottom = 'auto'
  element.style.left = `${left - parent.left}px`
  element.style.top = `${top - parent.top}px`
}

const cleanups = new WeakMap<HTMLElement, () => void>()

// Puts a popup at a spot on screen, as a drag there would, and keeps it there for next time.
// whole: all of it in view, below the top bar, not just its header. Not for .inside popups:
// they would go back to their old spot when the window resizes.
export function movePanel(element: HTMLElement, key: string | undefined, left: number, top: number, whole = false) {
  const rect = element.getBoundingClientRect()
  const spot = whole ? clampInside(left, top, rect) : { left: clampLeft(left, rect.width), top: clampTop(top) }
  place(element, spot.left, spot.top)
  if (key) save(key, spot)
}

// Where a named popup opens the first time, before it is mounted.
export function savePanelPlace(key: string, place: PanelPlace) {
  save(key, place)
}

// A named popup that will not open again leaves nothing behind.
export function forgetPanel(key: string) {
  const all = load()
  if (!(key in all)) return
  delete all[key]
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
  }
  catch { /* storage blocked: nothing was kept there either */ }
}

// v-draggable-panel: a popup can be moved by dragging its <header>. Buttons and fields in
// the header still work. Given a name (v-draggable-panel="'log'"), the popup reopens where it
// was last left, at the height it was last resized to.
// v-draggable-panel.inside: no part of it can leave the screen, also when the window shrinks.
// For popups whose CSS sets their height. A popup with a data-panel-locked attribute stays put.
export const vDraggablePanel: Directive<HTMLElement, string | undefined, 'inside'> = {
  mounted(element, binding) {
    element.dataset.draggablePanel = ''
    const key = binding.value
    const inside = Boolean(binding.modifiers.inside)
    // Where the player put it; undefined while it is still in its own place.
    let spot: { left: number, top: number } | undefined

    const clamp = (left: number, top: number) => {
      const rect = element.getBoundingClientRect()
      return inside ? clampInside(left, top, rect) : { left: clampLeft(left, rect.width), top: clampTop(top) }
    }
    // A popup stretched between top and bottom keeps its height once it only has a top.
    // getComputedStyle cannot tell: it gives a positioned element's bottom in pixels, never
    // "auto". So let go of the bottom and see whether the height changes. Popups that only
    // have a top keep growing with their content, e.g. larger cards in the pile popup.
    const keepHeight = () => {
      if (inside || element.style.height) return
      const stretched = element.getBoundingClientRect().height
      const bottom = element.style.bottom
      element.style.bottom = 'auto'
      const natural = element.getBoundingClientRect().height
      element.style.bottom = bottom
      if (Math.abs(natural - stretched) > 1) element.style.height = `${stretched}px`
    }

    const saved = key ? load()[key] : undefined
    if (saved?.height) element.style.height = `${Math.min(saved.height, window.innerHeight - 20)}px`
    if (saved?.width) element.style.width = `${Math.min(saved.width, window.innerWidth - 20)}px`
    if (saved?.left !== undefined && saved.top !== undefined) {
      if (!saved.height) keepHeight()
      spot = { left: saved.left, top: saved.top }
      const { left, top } = clamp(spot.left, spot.top)
      place(element, left, top)
    }

    const start = (event: PointerEvent) => {
      const target = event.target as HTMLElement
      const header = target.closest('header')
      if (event.button !== 0 || !header || header.parentElement !== element) return
      if (element.dataset.panelLocked !== undefined) return
      if (target.closest('button, input, select, textarea, a, summary, label')) return
      event.preventDefault()
      event.stopPropagation()
      const rect = element.getBoundingClientRect()
      const origin = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top }
      let moved = false
      header.setPointerCapture(event.pointerId)
      const move = (next: PointerEvent) => {
        const dx = next.clientX - origin.x
        const dy = next.clientY - origin.y
        if (!moved) {
          // A click on the header is not a drag.
          if (Math.hypot(dx, dy) < 3) return
          moved = true
          keepHeight()
        }
        spot = clamp(origin.left + dx, origin.top + dy)
        place(element, spot.left, spot.top)
      }
      const end = () => {
        header.removeEventListener('pointermove', move)
        header.removeEventListener('pointerup', end)
        header.removeEventListener('pointercancel', end)
        if (key && moved && spot) save(key, spot)
      }
      header.addEventListener('pointermove', move)
      header.addEventListener('pointerup', end)
      header.addEventListener('pointercancel', end)
    }
    element.addEventListener('pointerdown', start)

    if (inside) {
      // Goes back to where the player put it once there is room again.
      const onResize = () => {
        if (!spot) return
        const { left, top } = clamp(spot.left, spot.top)
        place(element, left, top)
      }
      window.addEventListener('resize', onResize)
      cleanups.set(element, () => window.removeEventListener('resize', onResize))
    }
  },
  beforeUnmount(element, binding) {
    cleanups.get(element)?.()
    // A popup the player resized (CSS resize writes an inline height and width) reopens at that size.
    const key = binding.value
    if (!key || getComputedStyle(element).resize === 'none') return
    const rect = element.getBoundingClientRect()
    const size: PanelPlace = {}
    if (element.style.height) size.height = rect.height
    if (element.style.width) size.width = rect.width
    if (size.height || size.width) save(key, size)
  },
}
