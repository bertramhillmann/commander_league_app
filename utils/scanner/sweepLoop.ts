import { readText, warmOcr } from './ocr'
import { isConfident, matchTitle, type NameIndex, type SetIndex, type TitleMatch } from './cardNames'
import { DETECTED_CARD_HEIGHT, DETECTED_CARD_WIDTH, detectCards, type DetectedCard } from './cardDetector'
import { parseCollectorLines } from './collector'
import { collectorImage, difference, drawRegion, signature, tightTitleImage, titleImage, type Rect } from './frames'
import { cardFeature, compareCards } from './imageMatch'
import type { PrintingSearch } from './printingSearch'
import type { ScanHit, ScanPhase } from './scanLoop'
import { createSweepTracker, type SweepQuad, type SweepSighting, type SweepTrack } from './sweep'

// The sweep loop: whenever the picture is steady enough to be sharp, find the cards
// in the frame (OpenCV, see cardDetector), straighten each one and read its title
// exactly like a card held in the frame. Cards are followed from frame to frame
// (see sweep.ts) and each one is reported once. Only cards worth reading are read:
// not the ones already counted, which are known by where they lie, and not the ones
// too small or too blurred for the letters to come out. Works best with cards lying
// apart on a plain surface. A card read once but not counted after a moment is offered
// to the player to add by hand (see SweepState.pending and accept).

export interface SweepBox {
  key: string
  /** card: found, name not read. seen: name read once. counted: in the scan list. */
  state: 'card' | 'seen' | 'counted'
  name?: string
  /** What the OCR read on the title, for the debug view. */
  text?: string
  /** How sharp the title band is (see cardDetector), for the debug view. */
  sharpness?: number
  /** Why the card was not read this frame, for the debug view. */
  skipped?: 'small' | 'blurry' | 'counted' | 'queue'
  /** How much the card looks like the one followed at its place, -1 to 1, for the debug view. */
  likeness?: number
  /** The card's corners in video pixels (top left, top right, bottom right, bottom left). */
  points: Array<{ x: number, y: number }>
}

/** A card read but not counted yet: the player may add it by hand. */
export interface SweepPending {
  id: number
  name: string
  /** When the card was read as this name first. */
  since: number
}

export interface SweepState {
  phase: ScanPhase
  motion: number
  /** Cards found in the last frame read. */
  boxes: SweepBox[]
  /** Cards read but not counted yet, seen lately. */
  pending: SweepPending[]
  /** How long the last frame took (finding the cards and reading them), for tuning. */
  readMs?: number
}

export interface SweepLoopOptions {
  video: HTMLVideoElement
  names: NameIndex
  /** The set the player is scanning, once its names are loaded; null otherwise. */
  set?: () => SetIndex | null
  onHit: (hit: ScanHit) => PrintingSearch | void
  onState?: (state: SweepState) => void
}

const TICK_MS = 120
/** Longest side of the frame handed to the detection: the camera's full picture, so titles keep every pixel they have. */
const MAX_SIDE = 4096
/** Picture change below which a frame is sharp enough to read (camera moving slowly). */
const STEADY = 14
/** Cards read per frame at most (sharpest first): a title takes a tenth to a fifth of a second, twice if unclear. */
const MAX_READ = 6
/** Cards narrower than this in the frame are too small for their letters to be read: outlined, not read. */
const MIN_CARD_WIDTH = 200
/** Title sharpness (see cardDetector) below which the letters are too blurred to read. Tune with the debug view. */
const MIN_SHARPNESS = 7
/** Boxes stay on screen this long after the frame they were found in. */
const BOX_LINGER_MS = 1500
/** A card looking less like the card followed at its place than this (see imageMatch) is another card. */
const SAME_CARD = 0.7

const WHOLE_CARD: Rect = { x: 0, y: 0, w: DETECTED_CARD_WIDTH, h: DETECTED_CARD_HEIGHT }

/** The canvases one card is read with; several cards are read at the same time, each on its own. */
interface ReadCanvases {
  card: HTMLCanvasElement
  cardContext: CanvasRenderingContext2D
  title: HTMLCanvasElement
}

function createReadCanvases(): ReadCanvases {
  const card = document.createElement('canvas')
  card.width = DETECTED_CARD_WIDTH
  card.height = DETECTED_CARD_HEIGHT
  return { card, cardContext: card.getContext('2d', { willReadFrequently: true })!, title: document.createElement('canvas') }
}

function quadOf(card: DetectedCard): SweepQuad {
  const [topLeft, topRight, bottomRight, bottomLeft] = card.points as [DetectedCard['points'][number], DetectedCard['points'][number], DetectedCard['points'][number], DetectedCard['points'][number]]
  return {
    x: (topLeft.x + topRight.x + bottomRight.x + bottomLeft.x) / 4,
    y: (topLeft.y + topRight.y + bottomRight.y + bottomLeft.y) / 4,
    size: (Math.hypot(topRight.x - topLeft.x, topRight.y - topLeft.y) + Math.hypot(bottomRight.x - bottomLeft.x, bottomRight.y - bottomLeft.y)) / 2,
  }
}

export function createSweepLoop(options: SweepLoopOptions) {
  const tracker = createSweepTracker()
  let running = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let previous: Uint8Array | null = null
  let boxes: SweepBox[] = []
  let boxesAt = 0
  let readMs: number | undefined
  let lastMotion = 0

  const signatureCanvas = document.createElement('canvas')
  const frameCanvas = document.createElement('canvas')
  const readCanvases: ReadCanvases[] = []
  const collectorCanvas = document.createElement('canvas')
  const thumbCanvas = document.createElement('canvas')

  function readCanvasesFor(slot: number) {
    return (readCanvases[slot] ??= createReadCanvases())
  }

  function report(phase: ScanPhase, motion: number) {
    const now = Date.now()
    if (boxes.length && now - boxesAt > BOX_LINGER_MS) boxes = []
    lastMotion = motion
    const pending = tracker.unlocked(now).map((track) => ({ id: track.id, name: track.name!, since: track.namedAt }))
    options.onState?.({ phase, motion, boxes, pending, readMs })
  }

  /** Reads a card's title, with a second, tighter look when the first is unclear. */
  async function readTitle(card: DetectedCard, canvases: ReadCanvases): Promise<{ text: string, match: TitleMatch | null }> {
    const set = options.set?.() ?? null
    canvases.cardContext.putImageData(card.image, 0, 0)
    let title = await readText(titleImage(canvases.card, WHOLE_CARD, canvases.title), 'title')
    let match = matchTitle(title.text, options.names, set)
    if (running && !isConfident(match)) {
      title = await readText(tightTitleImage(canvases.card, WHOLE_CARD, canvases.title), 'title')
      match = matchTitle(title.text, options.names, set)
    }
    return { text: title.text, match: isConfident(match) ? match : null }
  }

  /** A small picture of a card as the camera saw it. */
  function thumbnailOf(card: DetectedCard) {
    const { card: cardCanvas, cardContext } = readCanvasesFor(0)
    cardContext.putImageData(card.image, 0, 0)
    drawRegion(cardCanvas, WHOLE_CARD, thumbCanvas, 200, (200 * DETECTED_CARD_HEIGHT) / DETECTED_CARD_WIDTH)
    return thumbCanvas.toDataURL('image/jpeg', 0.72)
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
    const cards = await detectCards(frame)
    if (!running) return
    const quads = cards.map(quadOf)
    let trackOf: SweepTrack[] = [...tracker.beginFrame(quads, Date.now())]

    // Cards lying at even spacing look the same after the picture moved by one spacing:
    // a card placed on a known track has to look like that card, or no placement is trusted.
    const { card: checkCanvas, cardContext: checkContext } = readCanvasesFor(0)
    const pictures = cards.map((card) => {
      checkContext.putImageData(card.image, 0, 0)
      return cardFeature(checkCanvas, 0, 0, DETECTED_CARD_WIDTH, DETECTED_CARD_HEIGHT)
    })
    const likeness = cards.map((_, index) => {
      const known = trackOf[index]!.picture
      return known ? compareCards(known, pictures[index]!) : undefined
    })
    if (likeness.some((value) => value !== undefined && value < SAME_CARD)) trackOf = [...tracker.distrust(Date.now())]
    trackOf.forEach((track, index) => { track.picture = pictures[index] })

    // Which cards to read: not the counted ones, nor those too small or blurred. Cards read
    // once already come first (a second reading counts them), then the sharpest.
    const skipped = new Map<DetectedCard, SweepBox['skipped']>()
    const readable: number[] = []
    cards.forEach((card, index) => {
      if (trackOf[index]!.counted) skipped.set(card, 'counted')
      else if (quads[index]!.size < MIN_CARD_WIDTH) skipped.set(card, 'small')
      else if (card.sharpness < MIN_SHARPNESS) skipped.set(card, 'blurry')
      else readable.push(index)
    })
    readable.sort((left, right) =>
      Number(trackOf[right]!.name !== null) - Number(trackOf[left]!.name !== null)
      || cards[right]!.sharpness - cards[left]!.sharpness)
    const reading = readable.slice(0, MAX_READ)
    for (const index of readable.slice(MAX_READ)) skipped.set(cards[index]!, 'queue')

    // All at once: the OCR workers share the work (see ocr.ts).
    const results = await Promise.all(reading.map((index, slot) => readTitle(cards[index]!, readCanvasesFor(slot))))
    if (!running) return

    const textOf = new Map<DetectedCard, string>()
    const named: Array<{ index: number, sighting: SweepSighting }> = []
    results.forEach((result, slot) => {
      const index = reading[slot]!
      textOf.set(cards[index]!, result.text)
      if (!result.match) return
      named.push({
        index,
        sighting: {
          ...quads[index]!,
          name: result.match.name,
          cost: result.match.cost,
          margin: result.match.runnerUpCost - result.match.cost,
          inSet: result.match.inSet,
        },
      })
    })

    // Surest readings first: when two cards nearby were read the same, the better read keeps the older track.
    named.sort((left, right) => left.sighting.cost - right.sighting.cost)
    const now = Date.now()
    const countedNow: Array<{ track: SweepTrack, card: DetectedCard }> = []
    for (const { index, sighting } of named) {
      const { track, counted } = tracker.sight(index, sighting, now)
      trackOf[index] = track
      if (counted) countedNow.push({ track, card: cards[index]! })
      // Not counted yet: keep how it looks, in case the player adds it by hand.
      else if (!track.counted) track.preview = { thumbnail: thumbnailOf(cards[index]!), feature: pictures[index]! }
    }
    tracker.endFrame(now)

    const { card: cardCanvas, cardContext } = readCanvasesFor(0)
    for (const { track, card } of countedNow) {
      cardContext.putImageData(card.image, 0, 0)
      drawRegion(cardCanvas, WHOLE_CARD, thumbCanvas, 200, (200 * DETECTED_CARD_HEIGHT) / DETECTED_CARD_WIDTH)
      const hit: ScanHit = {
        name: track.name!,
        thumbnail: thumbCanvas.toDataURL('image/jpeg', 0.72),
        // The card is cut out exactly: one picture is enough for the comparison.
        features: [cardFeature(cardCanvas, 0, 0, DETECTED_CARD_WIDTH, DETECTED_CARD_HEIGHT)],
      }
      // The player hears of the card at once; its bottom line (small in a frame with several
      // cards) is tried once after that, then the printing is decided by picture.
      const search = options.onHit(hit)
      const collector = await readText(collectorImage(cardCanvas, WHOLE_CARD, collectorCanvas), 'collector').catch(() => null)
      if (!running) {
        search?.close()
        return
      }
      const info = collector ? parseCollectorLines(collector.text) : {}
      if (info.set) search?.collector(info)
      search?.close()
    }

    readMs = Math.round(performance.now() - started)
    boxes = cards.map((card, index) => {
      const track = trackOf[index]!
      return {
        key: `track-${track.id}`,
        state: track.counted ? 'counted' : track.name ? 'seen' : 'card',
        name: track.name ?? undefined,
        text: textOf.get(card),
        sharpness: card.sharpness,
        skipped: skipped.get(card),
        likeness: likeness[index],
        points: card.points.map((point) => ({ x: point.x / scale, y: point.y / scale })),
      }
    })
    boxesAt = Date.now()
    // The picture moved on while the cards were read: the next tick compares with now, not with before.
    previous = signature(video, whole, signatureCanvas)
    report(countedNow.length ? 'waiting' : 'searching', motion)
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
      void warmOcr()
      void tick(++run)
    },
    stop() {
      running = false
      clearTimeout(timer)
    },
    /**
     * Adds a card the player pointed at (see SweepState.pending) on their word, with
     * the camera's last picture of it. Its printing is found by picture and set only;
     * the bottom line is not read. False when the card is gone or counted meanwhile.
     */
    accept(id: number) {
      const track = tracker.count(id)
      if (!track?.preview) return false
      const search = options.onHit({ name: track.name!, thumbnail: track.preview.thumbnail, features: [track.preview.feature] })
      search?.close()
      const key = `track-${id}`
      boxes = boxes.map((box) => (box.key === key ? { ...box, state: 'counted' } : box))
      report('waiting', lastMotion)
      return true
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
