import type { Ref } from 'vue'
import { LINE_COLORS, LINE_WIDTHS, type TableAction, type TableLine } from '~/utils/play'
import { sendable, splitLine, touchesLine, trimLine, type LineField, type LinePoint } from '~/utils/tableLines'

export type PencilTool = 'pen' | 'eraser' | null

const PENCIL_KEY = 'lcl-table-pencil'
// Long enough for a slow connection: a line the table never confirms goes (or comes back).
const PENDING_MS = 3000
// How far around the pointer the eraser wipes, in screen pixels.
const ERASER_REACH = 9

/**
 * The pencil on the play table: freehand lines on the battlefields, under the cards and over
 * the areas, for everyone at the table. While a tool is picked, the table page hands it the
 * left-drags (or a finger) that start on a battlefield.
 *
 * A stroke is taken in table pixels, so zooming or moving the table mid-stroke changes nothing,
 * and is laid on every battlefield it crosses as that seat's own line (see utils/tableLines).
 * The eraser wipes whole lines: the ones you drew, and anyone's on your own battlefield.
 */
export function useTablePencil(options: {
  // The board the camera moves the table in; the table's origin is its top left corner.
  viewport: Ref<HTMLElement | undefined>
  camera: { x: number, y: number, zoom: number }
  you: () => string
  // The lines on the table, as the table last sent them.
  lines: () => TableLine[] | undefined
  canPlay: () => boolean
  act: (action: TableAction) => void
}) {
  const tool = ref<PencilTool>(null)
  // Ink and thickness, kept for the next table.
  const color = ref<string>(LINE_COLORS[1])
  const width = ref<number>(LINE_WIDTHS[1])
  onMounted(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PENCIL_KEY) ?? '{}')
      if ((LINE_COLORS as readonly string[]).includes(saved.color)) color.value = saved.color
      if ((LINE_WIDTHS as readonly number[]).includes(saved.width)) width.value = saved.width
    } catch {
      // Unreadable settings fall back to the defaults.
    }
  })
  watch([color, width], () => localStorage.setItem(PENCIL_KEY, JSON.stringify({ color: color.value, width: width.value })))

  // The stroke being drawn, in table pixels, and the battlefields it can land on.
  const stroke = shallowRef<{ pointer: number, points: LinePoint[], fields: LineField[] }>()
  // The eraser while it is held down, with the lines it has wiped so far.
  let wipe: { pointer: number, fields: LineField[], last: LinePoint, ids: Set<string> } | undefined
  // Drawn or wiped here and not yet confirmed by the table: shown, or hidden, at once.
  const pending = shallowRef<TableLine[]>([])
  const wiped = shallowRef<ReadonlySet<string>>(new Set())
  let pendingCount = 0
  let pendingTimer: ReturnType<typeof setTimeout> | undefined
  let wipedTimer: ReturnType<typeof setTimeout> | undefined

  function tablePoint(clientX: number, clientY: number): LinePoint {
    const bounds = options.viewport.value?.getBoundingClientRect()
    const { camera } = options
    return { x: (clientX - (bounds?.left ?? 0) - camera.x) / camera.zoom, y: (clientY - (bounds?.top ?? 0) - camera.y) / camera.zoom }
  }

  // Every battlefield's play area, in table pixels.
  function fields(): LineField[] {
    const seats = options.viewport.value?.querySelectorAll<HTMLElement>('.seat[data-seat]') ?? []
    return [...seats].flatMap((seat) => {
      const area = seat.querySelector<HTMLElement>('.seat__area')
      const rect = area?.getBoundingClientRect()
      if (!area || !rect?.width || !rect.height) return []
      const corner = tablePoint(rect.left, rect.top)
      return [{
        seat: seat.dataset.seat!, left: corner.x, top: corner.y,
        width: rect.width / options.camera.zoom, height: rect.height / options.camera.zoom,
        mirrored: area.classList.contains('seat__area--mirrored'),
      }]
    })
  }

  const canWipe = (line: TableLine) => line.by === options.you() || line.seat === options.you()
  // What Erase all takes away.
  const wipeable = computed(() => (options.lines() ?? []).filter(canWipe))

  const draft = computed<TableLine[]>(() => {
    const drawing = stroke.value
    if (!drawing) return []
    return splitLine(drawing.points, drawing.fields)
      .map((piece, index) => ({ id: `draft-${index}`, by: options.you(), color: color.value, width: width.value, ...piece }))
  })

  // Each seat's lines as they show right now: the table's, without the ones just wiped, then
  // the ones on their way to the table and the stroke under the pointer.
  const linesBySeat = computed(() => {
    const bySeat = new Map<string, TableLine[]>()
    for (const line of [...(options.lines() ?? []), ...pending.value, ...draft.value]) {
      if (wiped.value.has(line.id)) continue
      const list = bySeat.get(line.seat)
      if (list) list.push(line)
      else bySeat.set(line.seat, [line])
    }
    return bySeat
  })

  // The table answered: a line it now has is no longer pending, a wiped one it dropped is gone.
  const lineKey = (line: TableLine) => `${line.seat}|${line.color}|${line.width}|${line.points.join()}`
  watch(options.lines, (lines) => {
    if (pending.value.length) {
      const drawn = new Set((lines ?? []).map(lineKey))
      const waiting = pending.value.filter(line => !drawn.has(lineKey(line)))
      if (waiting.length !== pending.value.length) pending.value = waiting
    }
    if (wiped.value.size) {
      const left = new Set((lines ?? []).filter(line => wiped.value.has(line.id)).map(line => line.id))
      if (left.size !== wiped.value.size) wiped.value = left
    }
  })

  function wipeAt(point: LinePoint) {
    if (!wipe) return
    const reach = ERASER_REACH / options.camera.zoom
    let hit = false
    for (const line of options.lines() ?? []) {
      if (wipe.ids.has(line.id) || !canWipe(line)) continue
      const field = wipe.fields.find(entry => entry.seat === line.seat)
      if (!field || !touchesLine(point, reach, line, field)) continue
      wipe.ids.add(line.id)
      hit = true
    }
    if (hit) wiped.value = new Set([...wiped.value, ...wipe.ids])
  }

  // A left button (or a finger) went down on a battlefield while a tool is picked.
  function start(event: PointerEvent) {
    if (!tool.value || !options.canPlay()) return
    event.preventDefault()
    try { options.viewport.value?.setPointerCapture(event.pointerId) } catch {}
    const point = tablePoint(event.clientX, event.clientY)
    if (tool.value === 'eraser') {
      wipe = { pointer: event.pointerId, fields: fields(), last: point, ids: new Set() }
      wipeAt(point)
    } else {
      stroke.value = { pointer: event.pointerId, points: [point], fields: fields() }
    }
  }

  function move(event: PointerEvent) {
    const drawing = stroke.value
    if (drawing?.pointer === event.pointerId) {
      // Every place the pointer passed since the last frame, for a smooth line.
      const steps = event.getCoalescedEvents?.() ?? []
      for (const step of steps.length ? steps : [event]) {
        const point = tablePoint(step.clientX, step.clientY)
        const last = drawing.points[drawing.points.length - 1]!
        if (Math.hypot(point.x - last.x, point.y - last.y) * options.camera.zoom >= 1.5) drawing.points.push(point)
      }
      triggerRef(stroke)
    } else if (wipe?.pointer === event.pointerId) {
      // Step by step along the way, so a fast swipe misses no line.
      const point = tablePoint(event.clientX, event.clientY)
      const { last } = wipe
      const steps = Math.max(1, Math.ceil(Math.hypot(point.x - last.x, point.y - last.y) * options.camera.zoom / ERASER_REACH))
      for (let step = 1; step <= steps; step++) {
        wipeAt({ x: last.x + (point.x - last.x) * step / steps, y: last.y + (point.y - last.y) * step / steps })
      }
      wipe.last = point
    }
  }

  // The button came up (or the pointer was lost): the stroke goes to the table. Without an
  // event, whatever is under way ends.
  function end(event?: PointerEvent) {
    const drawing = stroke.value
    if (drawing && (!event || event.pointerId === drawing.pointer)) {
      stroke.value = undefined
      const lines = options.canPlay() ? sendable(splitLine(trimLine(drawing.points), drawing.fields)) : []
      if (lines.length) {
        const ink = { by: options.you(), color: color.value, width: width.value }
        pending.value = [...pending.value, ...lines.map(line => ({ id: `pending-${++pendingCount}`, ...ink, ...line }))]
        options.act({ type: 'line', color: ink.color, width: ink.width, lines })
        clearTimeout(pendingTimer)
        pendingTimer = setTimeout(() => { pending.value = [] }, PENDING_MS)
      }
    }
    if (wipe && (!event || event.pointerId === wipe.pointer)) {
      const ids = [...wipe.ids]
      wipe = undefined
      if (ids.length) {
        options.act({ type: 'lineErase', ids })
        clearTimeout(wipedTimer)
        // Refused or never answered: the lines come back, unless the eraser is at work again.
        wipedTimer = setTimeout(() => { if (!wipe) wiped.value = new Set() }, PENDING_MS)
      }
    }
  }

  // A pinch took over, or Esc: the stroke under way is thrown away; what the eraser already
  // wiped still goes.
  function drop() {
    stroke.value = undefined
    end()
  }

  function clear() {
    if (wipeable.value.length) options.act({ type: 'lineClear' })
  }

  onBeforeUnmount(() => {
    clearTimeout(pendingTimer)
    clearTimeout(wipedTimer)
  })

  return { tool, color, width, linesBySeat, wipeable, start, move, end, drop, clear }
}
