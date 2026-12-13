// Card detection for the scanner's sweep mode, in its own thread so the camera view
// stays smooth. Uses OpenCV.js (public/opencv, copied there on install).
//
// For a camera frame it finds the outlines of cards lying apart on a plain surface:
// edges, closed shapes with four corners and a card's proportions. Each card found
// is straightened and returned at 488 x 680 pixels, like a Scryfall card image, so
// the scanner reads it exactly like a card held in the frame.
//
// Messages in:  { type: 'init' }
//               { type: 'detect', id, width, height, buffer }  (RGBA pixels)
// Messages out: { type: 'ready' } | { type: 'error', message }
//               { type: 'result', id, cards: [{ points, buffer }] }
//                 points: four corners in frame pixels (top left, top right, bottom right, bottom left)
//                 buffer: RGBA pixels of the straightened card

const CARD_WIDTH = 488
const CARD_HEIGHT = 680
/** Frames are searched at this size (longest side): plenty for outlines, and quick. */
const DETECT_SIDE = 800
/** A card covers at least this share of the frame, at most that. */
const MIN_AREA = 0.012
const MAX_AREA = 0.9
/** Short side : long side of a card is 63 : 88 (0.716); perspective stretches it a little. */
const MIN_ASPECT = 0.6
const MAX_ASPECT = 0.85
const MAX_CARDS = 8

let cvPromise = null

function loadCv() {
  // The OpenCV module object has a then() of its own: wrap it, or resolve() would loop.
  cvPromise ??= new Promise((resolve, reject) => {
    try {
      importScripts('/opencv/opencv.js')
    } catch (error) {
      reject(error)
      return
    }
    const cv = self.cv
    if (cv && typeof cv.getBuildInformation === 'function') resolve({ cv })
    else cv.onRuntimeInitialized = () => resolve({ cv })
  })
  return cvPromise
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Top left, top right, bottom right, bottom left (for a card that is roughly upright). */
function orderCorners(points) {
  const bySum = [...points].sort((a, b) => a.x + a.y - (b.x + b.y))
  const byDiff = [...points].sort((a, b) => a.y - a.x - (b.y - b.x))
  return [bySum[0], byDiff[0], bySum[3], byDiff[3]]
}

function polygonArea(points) {
  let area = 0
  for (let index = 0; index < points.length; index++) {
    const a = points[index]
    const b = points[(index + 1) % points.length]
    area += a.x * b.y - b.x * a.y
  }
  return Math.abs(area) / 2
}

function contains(points, point) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i]
    const b = points[j]
    if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

function centerOf(points) {
  return { x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length }
}

/** The four corners of a rotated rectangle. */
function rectCorners(rect) {
  const angle = (rect.angle * Math.PI) / 180
  const cos = Math.cos(angle) / 2
  const sin = Math.sin(angle) / 2
  const { width, height } = rect.size
  const { x, y } = rect.center
  return [
    { x: x - cos * width + sin * height, y: y - sin * width - cos * height },
    { x: x + cos * width + sin * height, y: y + sin * width - cos * height },
    { x: x + cos * width - sin * height, y: y + sin * width + cos * height },
    { x: x - cos * width - sin * height, y: y - sin * width + cos * height },
  ]
}

function findOutlines(cv, small) {
  const gray = new cv.Mat()
  const edges = new cv.Mat()
  const contours = new cv.MatVector()
  const hierarchy = new cv.Mat()
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3))
  const found = []
  try {
    cv.cvtColor(small, gray, cv.COLOR_RGBA2GRAY)
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0)
    cv.Canny(gray, edges, 40, 120)
    // Close small gaps in a card's outline (glare, a dark border on a dark surface).
    cv.dilate(edges, edges, kernel)
    cv.findContours(edges, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)

    const frameArea = small.rows * small.cols
    for (let index = 0; index < contours.size(); index++) {
      const contour = contours.get(index)
      try {
        const area = cv.contourArea(contour)
        if (area < frameArea * MIN_AREA || area > frameArea * MAX_AREA) continue

        let corners = null
        const approx = new cv.Mat()
        cv.approxPolyDP(contour, approx, 0.02 * cv.arcLength(contour, true), true)
        if (approx.rows === 4 && cv.isContourConvex(approx)) {
          corners = []
          for (let point = 0; point < 4; point++) corners.push({ x: approx.data32S[point * 2], y: approx.data32S[point * 2 + 1] })
        }
        approx.delete()
        if (!corners) {
          // Rounded corners or a nick in the outline: a shape that fills its rotated box is still a card.
          const rect = cv.minAreaRect(contour)
          const boxArea = rect.size.width * rect.size.height
          if (boxArea > 0 && area / boxArea > 0.85) corners = rectCorners(rect)
        }
        if (!corners) continue

        const [topLeft, topRight, bottomRight, bottomLeft] = orderCorners(corners)
        const width = (distance(topLeft, topRight) + distance(bottomLeft, bottomRight)) / 2
        const height = (distance(topLeft, bottomLeft) + distance(topRight, bottomRight)) / 2
        // Upright cards only (title at the top): a card lying sideways is not read yet.
        if (width >= height) continue
        const aspect = width / height
        if (aspect < MIN_ASPECT || aspect > MAX_ASPECT) continue
        const points = [topLeft, topRight, bottomRight, bottomLeft]
        found.push({ points, area: polygonArea(points) })
      } finally {
        contour.delete()
      }
    }
  } finally {
    gray.delete()
    edges.delete()
    contours.delete()
    hierarchy.delete()
    kernel.delete()
  }

  // The same card is often found twice (both sides of its edge, or its inner frame): keep the outermost.
  found.sort((a, b) => b.area - a.area)
  const kept = []
  for (const outline of found) {
    if (kept.some((other) => contains(other.points, centerOf(outline.points)))) continue
    kept.push(outline)
    if (kept.length >= MAX_CARDS) break
  }
  return kept
}

function straighten(cv, frame, points) {
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, points.flatMap((point) => [point.x, point.y]))
  const to = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, CARD_WIDTH, 0, CARD_WIDTH, CARD_HEIGHT, 0, CARD_HEIGHT])
  const transform = cv.getPerspectiveTransform(from, to)
  const card = new cv.Mat()
  try {
    cv.warpPerspective(frame, card, transform, new cv.Size(CARD_WIDTH, CARD_HEIGHT), cv.INTER_LINEAR, cv.BORDER_REPLICATE)
    // A copy: the Mat's data lives in OpenCV's memory, which the next frame reuses.
    return new Uint8ClampedArray(card.data).buffer
  } finally {
    from.delete()
    to.delete()
    transform.delete()
    card.delete()
  }
}

async function detect({ id, width, height, buffer }) {
  const { cv } = await loadCv()
  const frame = new cv.Mat(height, width, cv.CV_8UC4)
  const small = new cv.Mat()
  try {
    frame.data.set(new Uint8ClampedArray(buffer))
    const scale = Math.min(1, DETECT_SIDE / Math.max(width, height))
    cv.resize(frame, small, new cv.Size(Math.round(width * scale), Math.round(height * scale)), 0, 0, cv.INTER_AREA)
    const cards = findOutlines(cv, small).map((outline) => {
      const points = outline.points.map((point) => ({ x: point.x / scale, y: point.y / scale }))
      return { points, buffer: straighten(cv, frame, points) }
    })
    self.postMessage({ type: 'result', id, cards }, cards.map((card) => card.buffer))
  } finally {
    frame.delete()
    small.delete()
  }
}

self.onmessage = async (event) => {
  const message = event.data
  try {
    if (message.type === 'init') {
      await loadCv()
      self.postMessage({ type: 'ready' })
    } else if (message.type === 'detect') {
      await detect(message)
    }
  } catch (error) {
    self.postMessage({ type: 'error', id: message.id, message: String(error?.message ?? error) })
  }
}
