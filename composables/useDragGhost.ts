import type { CursorZone } from '~/utils/play'

// A transparent picture for the browser's own drag image, so only the card drawn here travels.
const BLANK = import.meta.client
  ? Object.assign(new Image(), { src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' })
  : undefined
// How long the card takes to settle onto a pile, or to come back off it, in ms.
const GLIDE = 150

/**
 * The card you carry, drawn by the page instead of the browser, so it can change on the way:
 * over a pile it will land in, it shrinks onto the pile, as the others see it do (PlayCursors),
 * and the pile lights up on your screen.
 */
export function useDragGhost(options: {
  viewport: () => HTMLElement | undefined
  // Whether the carried card snaps to this pile (a [data-zone] element inside a [data-seat]).
  snapsTo: (zone: HTMLElement, seat: string) => boolean
}) {
  let holder: HTMLElement | undefined
  // The cards carried: the one picked up last (on top), the rest of a dragged selection before it.
  // Each with its upright size, its size and turn on screen, and its centre's offset from the
  // picked-up card's centre.
  let carried: Array<{ copy: HTMLElement, width: number, height: number, scale: number, angle: number, dx: number, dy: number }> = []
  // The pointer's offset from the picked-up card's centre.
  let offset = { x: 0, y: 0 }
  let snapped: HTMLElement | undefined
  let glideTimer: ReturnType<typeof setTimeout> | undefined

  // A card on screen, measured and copied; undefined when it cannot be drawn.
  function measure(el: HTMLElement, turned: boolean) {
    const rect = el.getBoundingClientRect()
    const width = el.offsetWidth
    const height = el.offsetHeight
    if (!width || !height || !rect.width || width === height) return undefined
    // The scale on screen, whatever the card or its fan is turned by: a box of w × h turned by
    // any angle and scaled by s is s·(w·c + h·n) wide and s·(w·n + h·c) tall, with c² + n² = 1.
    const across = (rect.width + rect.height) / (width + height)
    const apart = (rect.width - rect.height) / (width - height)
    const scale = Math.sqrt((across * across + apart * apart) / 2) || 1
    const transform = getComputedStyle(el).transform
    const matrix = turned && transform && transform !== 'none' ? new DOMMatrix(transform) : undefined
    const copy = el.cloneNode(true) as HTMLElement
    copy.removeAttribute('draggable')
    copy.style.cssText = `--w:${width}px;position:absolute;left:${-width / 2}px;top:${-height / 2}px;margin:0;width:${width}px;height:${height}px;`
      + `transition:transform ${GLIDE}ms ease;box-shadow:0 14px 24px -6px rgba(0,0,0,0.85);`
    return {
      copy, width, height, scale, angle: matrix ? Math.atan2(matrix.b, matrix.a) * 180 / Math.PI : 0,
      x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
    }
  }

  // Call in dragstart. False when the browser's own picture has to do (nothing drawn then).
  // others: the rest of a dragged selection, carried along where they lie from the picked-up card.
  function start(el: HTMLElement, event: DragEvent, turned: boolean, others: Array<{ el: HTMLElement, turned: boolean }> = []) {
    stop()
    if (!BLANK?.complete || !event.dataTransfer) return false
    const main = measure(el, turned)
    if (!main) return false
    offset = { x: event.clientX - main.x, y: event.clientY - main.y }
    carried = [
      ...others.flatMap(({ el: other, turned: otherTurned }) => {
        const card = other === el ? undefined : measure(other, otherTurned)
        return card ? [{ ...card, dx: card.x - main.x, dy: card.y - main.y }] : []
      }),
      { ...main, dx: 0, dy: 0 },
    ]

    holder = document.createElement('div')
    holder.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:10000;pointer-events:none;will-change:transform;'
    holder.append(...carried.map(card => card.copy))
    document.body.append(holder)
    event.dataTransfer.setDragImage(BLANK, 0, 0)
    move(event.clientX, event.clientY)
    return true
  }

  function move(x: number, y: number) {
    if (!holder || !carried.length) return
    const under = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-zone]')
    const seat = under?.closest<HTMLElement>('[data-seat]')?.dataset.seat
    const target = under && seat && options.snapsTo(under, seat) ? under : undefined
    const spot = target && seat ? locateSpot(options.viewport(), { seat, zone: target.dataset.zone as CursorZone }) : undefined
    const pile = spot ? target : undefined
    if (pile !== snapped) {
      snapped?.removeAttribute('data-snap')
      pile?.setAttribute('data-snap', '')
      snapped = pile
      glide()
    }
    // On a pile: upright, on its top card (or its empty outline) and just as big, so the pile's
    // name above stays in sight; the rest of a selection gathers under it, each a little lower.
    // Elsewhere: held where it was picked up, at the size it had, the rest where they lay.
    const top = spot && pile?.querySelector('.zone__cards > .table-card, .zone__empty')?.getBoundingClientRect()
    const onPile = top?.width ? { x: top.left + top.width / 2, y: top.top + top.height / 2, width: top.width } : spot
    const at = onPile ?? { x: x - offset.x, y: y - offset.y }
    holder.style.transform = `translate3d(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px, 0)`
    const last = carried.length - 1
    carried.forEach((card, index) => {
      const below = Math.min(6, last - index) * 3
      card.copy.style.transform = onPile
        ? `translate(${below}px, ${below}px) scale(${(onPile.width / card.width).toFixed(4)})`
        : `translate(${card.dx.toFixed(1)}px, ${card.dy.toFixed(1)}px) rotate(${card.angle.toFixed(2)}deg) scale(${card.scale.toFixed(4)})`
    })
  }

  // Onto a pile or off it, the card glides there instead of jumping.
  function glide() {
    if (!holder) return
    clearTimeout(glideTimer)
    holder.style.transition = `transform ${GLIDE}ms ease`
    glideTimer = setTimeout(() => { if (holder) holder.style.transition = '' }, GLIDE)
  }

  function stop() {
    clearTimeout(glideTimer)
    snapped?.removeAttribute('data-snap')
    snapped = undefined
    holder?.remove()
    holder = undefined
    carried = []
  }

  function track(event: DragEvent) {
    // A drag leaving the window reports the corner of the screen.
    if (!event.clientX && !event.clientY) return
    move(event.clientX, event.clientY)
  }

  onMounted(() => window.addEventListener('dragover', track, { passive: true }))
  onBeforeUnmount(() => {
    window.removeEventListener('dragover', track)
    stop()
  })

  return { start, stop }
}
