import type { Directive } from 'vue'

type PanelPlace = { left?: number, top?: number, height?: number }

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

function place(element: HTMLElement, left: number, top: number) {
  const parent = parentOffset(element)
  element.style.right = 'auto'
  element.style.bottom = 'auto'
  element.style.left = `${left - parent.left}px`
  element.style.top = `${top - parent.top}px`
}

// v-draggable-panel: a popup can be moved by dragging its <header>. Buttons and fields in
// the header still work. Given a name (v-draggable-panel="'log'"), the popup reopens where it
// was last left, at the height it was last resized to.
export const vDraggablePanel: Directive<HTMLElement, string | undefined> = {
  mounted(element, binding) {
    element.dataset.draggablePanel = ''
    const key = binding.value
    const saved = key ? load()[key] : undefined
    if (saved?.height) element.style.height = `${Math.min(saved.height, window.innerHeight - 20)}px`
    if (saved?.left !== undefined && saved.top !== undefined) {
      const rect = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      if (!saved.height && style.bottom !== 'auto' && style.top !== 'auto') element.style.height = `${rect.height}px`
      place(element, clampLeft(saved.left, rect.width), clampTop(saved.top))
    }

    const start = (event: PointerEvent) => {
      const target = event.target as HTMLElement
      const header = target.closest('header')
      if (event.button !== 0 || !header || header.parentElement !== element) return
      if (target.closest('button, input, select, textarea, a, summary, label')) return
      event.preventDefault()
      event.stopPropagation()
      const rect = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      // A popup stretched between top and bottom keeps its height once it only has a top.
      if (style.bottom !== 'auto' && style.top !== 'auto') element.style.height = `${rect.height}px`
      place(element, rect.left, rect.top)
      const origin = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top }
      let last = { left: rect.left, top: rect.top }
      header.setPointerCapture(event.pointerId)
      const move = (next: PointerEvent) => {
        last = {
          left: clampLeft(origin.left + next.clientX - origin.x, rect.width),
          top: clampTop(origin.top + next.clientY - origin.y),
        }
        place(element, last.left, last.top)
      }
      const end = () => {
        header.removeEventListener('pointermove', move)
        header.removeEventListener('pointerup', end)
        header.removeEventListener('pointercancel', end)
        if (key) save(key, last)
      }
      header.addEventListener('pointermove', move)
      header.addEventListener('pointerup', end)
      header.addEventListener('pointercancel', end)
    }
    element.addEventListener('pointerdown', start)
  },
  beforeUnmount(element, binding) {
    // A popup the player resized (CSS resize writes an inline height) reopens at that height.
    const key = binding.value
    if (!key || !element.style.height || getComputedStyle(element).resize === 'none') return
    save(key, { height: element.getBoundingClientRect().height })
  },
}
