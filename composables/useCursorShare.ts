import { CURSOR_ZONES, type CursorDrag, type CursorSpot, type CursorZone } from '~/utils/play'

// At most this often, in ms: about 20 updates a second, smoothed out on the other screens.
const INTERVAL = 50

/**
 * Shares where your pointer is on the table, and the card you drag, with everyone at it.
 * Only the shared table counts: over your hand it shows as pointing at your hand, and over
 * panels, menus or the toolbar it disappears.
 */
export function useCursorShare(options: {
  send: (payload: object) => boolean
  // False while spectating, disconnected or without a table: the cursor is hidden then.
  enabled: () => boolean
  you: () => string
  // The card being dragged, with where it is held as a fraction of its size; no id keeps it face down.
  drag: () => CursorDrag | undefined
}) {
  let pointer: { x: number, y: number } | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let sentAt = 0
  let last = 'null'

  function spotAt(x: number, y: number): { spot: CursorSpot, flip: boolean } | null {
    const el = document.elementFromPoint(x, y)
    if (!el) return null
    if (el.closest('.hand-dock')) return options.you() ? { spot: { seat: options.you(), zone: 'hand' }, flip: false } : null
    if (el.closest('.stack-rail, [data-cursor-stack]')) return { spot: { zone: 'stack' }, flip: false }
    const seatEl = el.closest<HTMLElement>('[data-seat]')
    const seat = seatEl?.dataset.seat
    if (!seatEl || !seat) return null
    const zone = el.closest<HTMLElement>('[data-zone]')?.dataset.zone
    if (zone && CURSOR_ZONES.includes(zone as CursorZone)) return { spot: { seat, zone: zone as CursorZone }, flip: false }
    if (!el.closest('.seat__field')) return null
    const area = seatEl.querySelector<HTMLElement>('.seat__area')
    const bounds = area?.getBoundingClientRect()
    if (!area || !bounds?.width || !bounds.height) return null
    // Measured like card positions: a seat across the table counts from its bottom edge.
    const flip = area.classList.contains('seat__area--mirrored')
    const round = (value: number) => Math.round(value * 10) / 10
    return {
      spot: {
        seat,
        x: round((x - bounds.left) / bounds.width * 100),
        y: round((flip ? bounds.bottom - y : y - bounds.top) / bounds.height * 100),
      },
      flip,
    }
  }

  function flush() {
    clearTimeout(timer)
    timer = undefined
    const found = options.enabled() && pointer ? spotAt(pointer.x, pointer.y) : null
    const held = found ? options.drag() : undefined
    // The grip is measured like the spot, so the card sits under the cursor the same way on every screen.
    const drag = held && found && 'x' in found.spot && found.flip ? { ...held, gy: 1 - held.gy } : held
    const payload = { spot: found?.spot ?? null, ...(drag ? { drag } : {}) }
    const signature = JSON.stringify(payload)
    if (signature === last) return
    if (!options.send({ type: 'cursor', ...payload })) return
    last = signature
    sentAt = Date.now()
  }

  function schedule() {
    if (timer) return
    timer = setTimeout(flush, Math.max(0, INTERVAL - (Date.now() - sentAt)))
  }

  function track(event: MouseEvent) {
    // A drag leaving the window reports the corner of the screen.
    if (event.type === 'dragover' && !event.clientX && !event.clientY) return
    pointer = { x: event.clientX, y: event.clientY }
    schedule()
  }

  function hide() {
    pointer = undefined
    flush()
  }

  function onVisibility() {
    if (document.visibilityState === 'hidden') hide()
  }

  // A dropped connection forgets what the table last saw.
  function reset() {
    last = 'null'
  }

  onMounted(() => {
    window.addEventListener('pointermove', track, { passive: true })
    window.addEventListener('dragover', track, { passive: true })
    // Zooming moves the table under a pointer that stays still.
    window.addEventListener('wheel', track, { passive: true })
    window.addEventListener('blur', hide)
    document.documentElement.addEventListener('mouseleave', hide)
    document.addEventListener('visibilitychange', onVisibility)
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    window.removeEventListener('pointermove', track)
    window.removeEventListener('dragover', track)
    window.removeEventListener('wheel', track)
    window.removeEventListener('blur', hide)
    document.documentElement.removeEventListener('mouseleave', hide)
    document.removeEventListener('visibilitychange', onVisibility)
  })

  // Where a point on screen is on the shared table, for pinging it; null off the table.
  function spotOf(x: number, y: number) {
    return spotAt(x, y)?.spot ?? null
  }
  // Where your pointer is on the shared table right now.
  function current() {
    return pointer ? spotOf(pointer.x, pointer.y) : null
  }

  // now() sends right away, for picking up or dropping a card.
  return { now: flush, reset, spotOf, current }
}
