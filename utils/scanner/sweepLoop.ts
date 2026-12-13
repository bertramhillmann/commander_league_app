import { readText } from './ocr'
import { isConfident, type NameIndex } from './cardNames'
import { DETECTED_CARD_HEIGHT, DETECTED_CARD_WIDTH, detectCards, type DetectedCard } from './cardDetector'
import { parseCollectorLines } from './collector'
import { collectorImage, difference, drawRegion, signature, tightTitleImage, titleImage, type Rect } from './frames'
import { cardFeature } from './imageMatch'
import type { PrintingSearch } from './printingSearch'
import type { ScanHit, ScanPhase } from './scanLoop'
import { createSweepTracker, type SweepSighting } from './sweep'

// The sweep loop: whenever the picture is steady enough to be sharp, find the cards
// in the frame (OpenCV, see cardDetector), straighten each one and read its title
// exactly like a card held in the frame. Cards are followed from frame to frame and
// each one is reported once. Works best with cards lying apart on a plain surface.

export interface SweepBox {
  key: string
  /** card: found, name not read. seen: name read once. counted: in the scan list. */
  state: 'card' | 'seen' | 'counted'
  name?: string
  /** What the OCR read on the title, for the debug view. */
  text?: string
  /** The card's corners in video pixels (top left, top right, bottom right, bottom left). */
  points: Array<{ x: number, y: number }>
}

export interface SweepState {
  phase: ScanPhase
  motion: number
  /** Cards found in the last frame read. */
  boxes: SweepBox[]
  /** How long the last frame took (finding the cards and reading them), for tuning. */
  readMs?: number
}

export interface SweepLoopOptions {
  video: HTMLVideoElement
  names: NameIndex
  onHit: (hit: ScanHit) => PrintingSearch | void
  onState?: (state: SweepState) => void
}

const TICK_MS = 120
/** Longest side of the frame searched for cards; cards are cut out of it at this size. */
const MAX_SIDE = 1600
/** Picture change below which a frame is sharp enough to read (camera moving slowly). */
const STEADY = 14
/** Cards read per frame at most (biggest first): a title takes a tenth to a fifth of a second, twice if unclear. */
const MAX_READ = 6
/** Boxes stay on screen this long after the frame they were found in. */
const BOX_LINGER_MS = 1500

const WHOLE_CARD: Rect = { x: 0, y: 0, w: DETECTED_CARD_WIDTH, h: DETECTED_CARD_HEIGHT }

function cardArea(points: DetectedCard['points']) {
  let area = 0
  for (let index = 0; index < points.length; index++) {
    const a = points[index]!
    const b = points[(index + 1) % points.length]!
    area += a.x * b.y - b.x * a.y
  }
  return Math.abs(area) / 2
}

export function createSweepLoop(options: SweepLoopOptions) {
  const tracker = createSweepTracker()
  let running = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let previous: Uint8Array | null = null
  let boxes: SweepBox[] = []
  let boxesAt = 0
  let readMs: number | undefined

  const signatureCanvas = document.createElement('canvas')
  const frameCanvas = document.createElement('canvas')
  const cardCanvas = document.createElement('canvas')
  cardCanvas.width = DETECTED_CARD_WIDTH
  cardCanvas.height = DETECTED_CARD_HEIGHT
  const cardContext = cardCanvas.getContext('2d', { willReadFrequently: true })!
  const titleCanvas = document.createElement('canvas')
  const collectorCanvas = document.createElement('canvas')
  const thumbCanvas = document.createElement('canvas')

  function report(phase: ScanPhase, motion: number) {
    if (boxes.length && Date.now() - boxesAt > BOX_LINGER_MS) boxes = []
    options.onState?.({ phase, motion, boxes, readMs })
  }

  async function step() {
    const { video } = options
    if (document.hidden || video.readyState < 2 || !video.videoWidth) return
    const whole = { x: 0, y: 0, w: video.videoWidth, h: video.videoHeight }

    const current = signature(video, whole, signatureCanvas)
    const motion = previous ? difference(current, previous) : 255
    previous = current
    if (motion > STEADY) return report('searching', motion)

    const scale = Math.min(1, MAX_SIDE / Math.max(whole.w, whole.h))
    const frameContext = drawRegion(video, whole, frameCanvas, whole.w * scale, whole.h * scale)
    const frame = frameContext.getImageData(0, 0, frameCanvas.width, frameCanvas.height)
    report('reading', motion)

    const started = performance.now()
    const cards = (await detectCards(frame)).sort((left, right) => cardArea(right.points) - cardArea(left.points))
    if (!running) return

    // Read the title of each card found, like a card held in the frame.
    const sightings: SweepSighting[] = []
    const cardOf = new Map<SweepSighting, DetectedCard>()
    const textOf = new Map<DetectedCard, string>()
    for (const card of cards.slice(0, MAX_READ)) {
      cardContext.putImageData(card.image, 0, 0)
      let title = await readText(titleImage(cardCanvas, WHOLE_CARD, titleCanvas), 'title')
      if (!running) return
      let match = options.names.match(title.text)
      if (!isConfident(match)) {
        // A second look, tighter around the letters: reads some titles the first one misses.
        title = await readText(tightTitleImage(cardCanvas, WHOLE_CARD, titleCanvas), 'title')
        if (!running) return
        match = options.names.match(title.text)
      }
      textOf.set(card, title.text)
      if (!isConfident(match)) continue
      const [topLeft, topRight, bottomRight, bottomLeft] = card.points as [DetectedCard['points'][number], DetectedCard['points'][number], DetectedCard['points'][number], DetectedCard['points'][number]]
      const sighting: SweepSighting = {
        name: match.name,
        cost: match.cost,
        x: (topLeft.x + topRight.x + bottomRight.x + bottomLeft.x) / 4,
        y: (topLeft.y + topRight.y + bottomRight.y + bottomLeft.y) / 4,
        size: (Math.hypot(topRight.x - topLeft.x, topRight.y - topLeft.y) + Math.hypot(bottomRight.x - bottomLeft.x, bottomRight.y - bottomLeft.y)) / 2,
      }
      sightings.push(sighting)
      cardOf.set(sighting, card)
    }

    const { counted, tracks } = tracker.update(sightings, Date.now())

    for (const track of counted) {
      const index = tracks.indexOf(track)
      const card = cardOf.get(sightings[index]!)
      if (!card) continue
      cardContext.putImageData(card.image, 0, 0)
      drawRegion(cardCanvas, WHOLE_CARD, thumbCanvas, 200, (200 * DETECTED_CARD_HEIGHT) / DETECTED_CARD_WIDTH)
      const hit: ScanHit = {
        name: track.name,
        thumbnail: thumbCanvas.toDataURL('image/jpeg', 0.72),
        // The card is cut out exactly: one picture is enough for the comparison.
        features: [cardFeature(cardCanvas, 0, 0, DETECTED_CARD_WIDTH, DETECTED_CARD_HEIGHT)],
      }
      // The bottom line is small in a frame with several cards; try it once, then decide by picture.
      const collector = await readText(collectorImage(cardCanvas, WHOLE_CARD, collectorCanvas), 'collector').catch(() => null)
      if (!running) return
      const search = options.onHit(hit)
      const info = collector ? parseCollectorLines(collector.text) : {}
      if (info.set) search?.collector(info)
      search?.close()
    }

    readMs = Math.round(performance.now() - started)
    const trackOf = new Map(sightings.map((sighting, index) => [cardOf.get(sighting), tracks[index]!]))
    boxes = cards.map((card, index) => {
      const track = trackOf.get(card)
      return {
        key: track ? `track-${track.id}` : `card-${index}`,
        state: track ? (track.counted ? 'counted' : 'seen') : 'card',
        name: track?.name,
        text: textOf.get(card),
        points: card.points.map((point) => ({ x: point.x / scale, y: point.y / scale })),
      }
    })
    boxesAt = Date.now()
    report(counted.length ? 'waiting' : 'searching', motion)
  }

  let run = 0
  async function tick(ownRun: number) {
    if (!running || ownRun !== run) return
    try {
      await step()
    } catch (error) {
      console.warn('[Scanner]', error)
    }
    if (running && ownRun === run) timer = setTimeout(() => tick(ownRun), TICK_MS)
  }

  return {
    start() {
      if (running) return
      running = true
      previous = null
      void tick(++run)
    },
    stop() {
      running = false
      clearTimeout(timer)
    },
    /** Forgets which cards were seen: everything in view counts again. */
    reset() {
      tracker.reset()
      boxes = []
    },
    get running() {
      return running
    },
  }
}

export type SweepLoop = ReturnType<typeof createSweepLoop>
