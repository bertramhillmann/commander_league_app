import type { Directive } from 'vue'

// v-draggable-panel: a popup can be moved by dragging its <header>. Buttons and fields in
// the header still work. Once moved, the popup keeps its place until it is closed.
export const vDraggablePanel: Directive<HTMLElement> = {
  mounted(element) {
    element.dataset.draggablePanel = ''
    const start = (event: PointerEvent) => {
      const target = event.target as HTMLElement
      const header = target.closest('header')
      if (event.button !== 0 || !header || header.parentElement !== element) return
      if (target.closest('button, input, select, textarea, a, summary, label')) return
      event.preventDefault()
      event.stopPropagation()
      const rect = element.getBoundingClientRect()
      // Positions are relative to the popup's containing block: the viewport for fixed popups.
      const fixed = getComputedStyle(element).position === 'fixed'
      const parent = fixed ? { left: 0, top: 0 } : (element.offsetParent ?? document.body).getBoundingClientRect()
      const style = getComputedStyle(element)
      // A popup stretched between top and bottom keeps its height once it only has a top.
      if (style.bottom !== 'auto' && style.top !== 'auto') element.style.height = `${rect.height}px`
      element.style.right = 'auto'
      element.style.bottom = 'auto'
      element.style.left = `${rect.left - parent.left}px`
      element.style.top = `${rect.top - parent.top}px`
      const origin = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top }
      header.setPointerCapture(event.pointerId)
      const move = (next: PointerEvent) => {
        // Keep at least the header on screen.
        const left = Math.min(window.innerWidth - 60, Math.max(60 - rect.width, origin.left + next.clientX - origin.x))
        const top = Math.min(window.innerHeight - 30, Math.max(0, origin.top + next.clientY - origin.y))
        element.style.left = `${left - parent.left}px`
        element.style.top = `${top - parent.top}px`
      }
      const end = () => {
        header.removeEventListener('pointermove', move)
        header.removeEventListener('pointerup', end)
        header.removeEventListener('pointercancel', end)
      }
      header.addEventListener('pointermove', move)
      header.addEventListener('pointerup', end)
      header.addEventListener('pointercancel', end)
    }
    element.addEventListener('pointerdown', start)
  },
}
