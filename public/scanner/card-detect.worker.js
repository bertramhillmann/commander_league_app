// Card detection for the scanner's sweep mode, in its own thread so the camera view
// stays smooth. Uses OpenCV.js (public/opencv, copied there on install).
//
// For a camera frame it finds the outlines of cards lying apart on a plain surface,
// in two ways that are merged: edges (any card on any surface) and the black border
// of modern cards (clean even on a wood or cloth surface, where edges are cluttered).
// Each card found is straightened and returned at 488 x 680 pixels, like a Scryfall
// card image, so the scanner reads it exactly like a card held in the frame, along
// with how sharp its title band is, so blurred cards are not read.
//
// Messages in:  { type: 'init' }
//               { type: 'detect', id, width, height, buffer }  (RGBA pixels)
// Messages out: { type: 'ready' } | { type: 'error', message }
//               { type: 'result', id, cards: [{ points, buffer, sharpness }] }
//                 points: four corners in frame pixels (top left, top right, bottom right, bottom left)
//                 buffer: RGBA pixels of the straightened card
//                 sharpness: spread of the Laplacian over the title band; small means blurred

const CARD_WIDTH = 488
const CARD_HEIGHT = 680
/** The title bar as a share of the card (left, top, width, height). Same as TITLE_BAND in utils/scanner/frames.ts. */
const TITLE_BAND = { x: 0.055, y: 0.035, w: 0.89, h: 0.08 }
/** Frames are searched at this size (longest side): plenty for outlines, and quick. */
const DETECT_SIDE = 800
/** A card covers at least this share of the frame, at most that. */
const MIN_AREA = 0.012
const MAX_AREA = 0.9
/** Short side : long side of a card is 63 : 88 (0.716); perspective stretches it a little. */
const MIN_ASPECT = 0.6
const MAX_ASPECT = 0.85
const MAX_CARDS = 8
/** Edge thresholds follow the frame's brightness: a dark table needs a lower one than a white one. */
const EDGE_UPPER_MIN = 60
const EDGE_UPPER_MAX = 150
const EDGE_LOWER_SHARE = 0.4
/** Dark border: pixels this much darker than their surroundings, which are looked at in a block this size (odd). */
const DARK_BLOCK = 41
const DARK_OFFSET = 20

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

/** The median brightness of a gray image. */
function medianBrightness(gray) {
  const histogram = new Uint32Array(256)
  const data = gray.data
  for (let index = 0; index < data.length; index++) histogram[data[index]]++
  const half = data.length / 2
  let seen = 0
  for (let value = 0; value < 256; value++) {
    seen += histogram[value]
    if (seen >= half) return value
  }
  return 255
}

/** The card-shaped outlines among the contours of a mask (edges or dark border). */
function cardShapes(cv, mask, frameArea, retrieval) {
  const contours = new cv.MatVector()
  const hierarchy = new cv.Mat()
  const found = []
  try {
    cv.findContours(mask, contours, hierarchy, retrieval, cv.CHAIN_APPROX_SIMPLE)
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
    contours.delete()
    hierarchy.delete()
  }
  return found.sort((a, b) => b.area - a.area)
}

function findOutlines(cv, small) {
  const gray = new cv.Mat()
  const edges = new cv.Mat()
  const dark = new cv.Mat()
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5))
  const frameArea = small.rows * small.cols
  let byEdges = []
  let byBorder = []
  try {
    cv.cvtColor(small, gray, cv.COLOR_RGBA2GRAY)
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0)

    // Edges, with thresholds set by how bright the scene is.
    const upper = Math.min(EDGE_UPPER_MAX, Math.max(EDGE_UPPER_MIN, medianBrightness(gray)))
    cv.Canny(gray, edges, Math.round(upper * EDGE_LOWER_SHARE), upper)
    // Close small gaps in a card's outline (glare, a dark border on a dark surface) without thickening it.
    cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, kernel)
    byEdges = cardShapes(cv, edges, frameArea, cv.RETR_LIST)

    // The black border of a modern card: a closed ring darker than its surroundings, whose outer side is the card.
    cv.adaptiveThreshold(gray, dark, 255, cv.ADAPTIVE_THRESH_MEAN_C, cv.THRESH_BINARY_INV, DARK_BLOCK, DARK_OFFSET)
    cv.morphologyEx(dark, dark, cv.MORPH_CLOSE, kernel)
    byBorder = cardShapes(cv, dark, frameArea, cv.RETR_EXTERNAL)
  } finally {
    gray.delete()
    edges.delete()
    dark.delete()
    kernel.delete()
  }

  // The same card is often found twice (both sides of its edge, its inner frame, or by both
  // ways): keep the outermost, and an outline by edges before one by border, which a shadow
  // next to the card can widen.
  const kept = []
  for (const outline of [...byEdges, ...byBorder]) {
    const center = centerOf(outline.points)
    if (kept.some((other) => contains(other.points, center) || contains(outline.points, centerOf(other.points)))) continue
    kept.push(outline)
    if (kept.length >= MAX_CARDS) break
  }
  return kept
}

/** How sharp the title band of a straightened card is: the spread of its Laplacian (0 for a flat picture). */
function titleSharpness(cv, card) {
  const gray = new cv.Mat()
  const laplacian = new cv.Mat()
  const mean = new cv.Mat()
  const deviation = new cv.Mat()
  let band = null
  try {
    cv.cvtColor(card, gray, cv.COLOR_RGBA2GRAY)
    band = gray.roi(new cv.Rect(
      Math.round(TITLE_BAND.x * CARD_WIDTH),
      Math.round(TITLE_BAND.y * CARD_HEIGHT),
      Math.round(TITLE_BAND.w * CARD_WIDTH),
      Math.round(TITLE_BAND.h * CARD_HEIGHT),
    ))
    cv.Laplacian(band, laplacian, cv.CV_16S, 1, 1, 0, cv.BORDER_DEFAULT)
    cv.meanStdDev(laplacian, mean, deviation)
    return deviation.data64F[0]
  } finally {
    band?.delete()
    gray.delete()
    laplacian.delete()
    mean.delete()
    deviation.delete()
  }
}

function straighten(cv, frame, points) {
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, points.flatMap((point) => [point.x, point.y]))
  const to = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, CARD_WIDTH, 0, CARD_WIDTH, CARD_HEIGHT, 0, CARD_HEIGHT])
  const transform = cv.getPerspectiveTransform(from, to)
  const card = new cv.Mat()
  try {
    // A small card is enlarged: cubic keeps its letters smoother than linear.
    const sourceWidth = (distance(points[0], points[1]) + distance(points[3], points[2])) / 2
    const interpolation = sourceWidth < CARD_WIDTH ? cv.INTER_CUBIC : cv.INTER_LINEAR
    cv.warpPerspective(frame, card, transform, new cv.Size(CARD_WIDTH, CARD_HEIGHT), interpolation, cv.BORDER_REPLICATE)
    const sharpness = titleSharpness(cv, card)
    // A copy: the Mat's data lives in OpenCV's memory, which the next frame reuses.
    return { buffer: new Uint8ClampedArray(card.data).buffer, sharpness }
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
      return { points, ...straighten(cv, frame, points) }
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
