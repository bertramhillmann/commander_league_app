import { MAX_LINE_PIECES, MAX_LINE_POINTS, type TableLine } from './play'

// The pencil's geometry. A stroke is taken in table pixels (the fixed table every screen
// shows), then laid on each battlefield it crosses as percentages of that play area.

export type LinePoint = { x: number, y: number }
// A battlefield's play area on the table, in table pixels. A mirrored one (a seat across the
// table) measures y from its bottom edge, like its cards.
export type LineField = { seat: string, left: number, top: number, width: number, height: number, mirrored: boolean }

// How far p lies from the stretch between a and b.
export function segmentDistance(p: LinePoint, a: LinePoint, b: LinePoint) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

// Drops the points a line does not need: none of them lay further than `tolerance` from the
// line that is left (Ramer–Douglas–Peucker). Corners stay corners.
export function simplifyLine(points: LinePoint[], tolerance: number) {
  if (points.length < 3) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const spans: Array<[number, number]> = [[0, points.length - 1]]
  while (spans.length) {
    const [first, last] = spans.pop()!
    let far = 0
    let index = -1
    for (let i = first + 1; i < last; i++) {
      const distance = segmentDistance(points[i]!, points[first]!, points[last]!)
      if (distance > far) {
        far = distance
        index = i
      }
    }
    if (index >= 0 && far > tolerance) {
      keep[index] = 1
      spans.push([first, index], [index, last])
    }
  }
  return points.filter((_, index) => keep[index])
}

// A finished stroke, light enough to send. Nearly every stroke is, once simplified by less
// than a pixel; a long scribble is sent as several lines (see sendable), and only one too long
// even for that is simplified further.
const MAX_STROKE_POINTS = (MAX_LINE_PIECES - 3) * (MAX_LINE_POINTS - 2)
export function trimLine(points: LinePoint[]) {
  let tolerance = 0.8
  let line = simplifyLine(points, tolerance)
  while (line.length > MAX_STROKE_POINTS) {
    tolerance *= 1.6
    line = simplifyLine(points, tolerance)
  }
  return line
}

// The lines of one stroke as the table takes them: none longer than MAX_LINE_POINTS (a longer
// one goes on in the next, from the point the last ended on), and no more than MAX_LINE_PIECES.
export function sendable(lines: Array<{ seat: string, points: number[] }>) {
  const size = MAX_LINE_POINTS * 2
  return lines.flatMap(({ seat, points }) => {
    const parts = []
    for (let start = 0; start === 0 || start < points.length - 2; start += size - 2) parts.push({ seat, points: points.slice(start, start + size) })
    return parts
  }).slice(0, MAX_LINE_PIECES)
}

const inside = (point: LinePoint, field: LineField) => point.x >= field.left && point.x <= field.left + field.width
  && point.y >= field.top && point.y <= field.top + field.height

// Where the way from p (on the field) to q (off it) crosses the field's edge.
function edgePoint(p: LinePoint, q: LinePoint, field: LineField) {
  let t = 1
  if (q.x < field.left) t = Math.min(t, (field.left - p.x) / (q.x - p.x))
  else if (q.x > field.left + field.width) t = Math.min(t, (field.left + field.width - p.x) / (q.x - p.x))
  if (q.y < field.top) t = Math.min(t, (field.top - p.y) / (q.y - p.y))
  else if (q.y > field.top + field.height) t = Math.min(t, (field.top + field.height - p.y) / (q.y - p.y))
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }
}

function toPercent(points: LinePoint[], field: LineField) {
  const round = (value: number) => Math.round(Math.min(100, Math.max(0, value)) * 10) / 10
  return points.flatMap((point) => {
    const y = (point.y - field.top) / field.height * 100
    return [round((point.x - field.left) / field.width * 100), round(field.mirrored ? 100 - y : y)]
  })
}

// A stroke as one line for each stretch of it that lies on a battlefield, each reaching to
// the battlefield's edge where the stroke goes on. A single point becomes a dot.
export function splitLine(points: LinePoint[], fields: LineField[]) {
  const pieces: Array<{ seat: string, points: number[] }> = []
  for (const field of fields) {
    let run: LinePoint[] = []
    const close = () => {
      if (run.length) pieces.push({ seat: field.seat, points: toPercent(run.length > 1 ? run : [run[0]!, run[0]!], field) })
      run = []
    }
    points.forEach((point, index) => {
      if (inside(point, field)) {
        if (!run.length && index > 0) run.push(edgePoint(point, points[index - 1]!, field))
        run.push(point)
      } else if (run.length) {
        run.push(edgePoint(points[index - 1]!, point, field))
        close()
      }
    })
    close()
  }
  return pieces
}

// The SVG path of a line on a play area of the given size.
export function linePath(points: number[], width: number, height: number, mirrored: boolean) {
  const round = (value: number) => Math.round(value * 10) / 10
  let path = ''
  for (let i = 0; i + 1 < points.length; i += 2) {
    const y = mirrored ? 100 - points[i + 1]! : points[i + 1]!
    path += `${i ? 'L' : 'M'}${round(points[i]! / 100 * width)} ${round(y / 100 * height)}`
  }
  return path
}

// Whether the eraser at `point` (table pixels), reaching `reach` around it, touches the line.
export function touchesLine(point: LinePoint, reach: number, line: TableLine, field: LineField) {
  const spot = (i: number) => {
    const y = field.mirrored ? 100 - line.points[i + 1]! : line.points[i + 1]!
    return { x: field.left + line.points[i]! / 100 * field.width, y: field.top + y / 100 * field.height }
  }
  const limit = reach + line.width / 2
  for (let i = 0; i + 3 < line.points.length; i += 2) {
    if (segmentDistance(point, spot(i), spot(i + 2)) <= limit) return true
  }
  return false
}
