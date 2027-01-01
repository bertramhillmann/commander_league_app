import { readFrameText, readText, warmOcr } from './ocr'
import { isConfident, matchTitle, type NameIndex, type SetIndex, type TitleMatch } from './cardNames'
import { DETECTED_CARD_HEIGHT, DETECTED_CARD_WIDTH, detectCards, type DetectedCard } from './cardDetector'
import { parseCollectorLines } from './collector'
import { collectorImage, difference, drawRegion, signature, tightTitleImage, titleImage, type Rect } from './frames'
import { cardFeature, compareCards } from './imageMatch'
import type { PrintingResult, PrintingSearch } from './printingSearch'
import type { ScanHit, ScanPhase } from './scanLoop'
import type { PictureLook, SetRecognizer } from './setRecognizer'
import { cardCandidates, cardFromTitle, findTitles, looseTitles, titleCenter, type TitleDetection } from './textSweep'
import { createSweepTracker, type SweepQuad, type SweepSighting, type SweepTrack } from './sweep'

// The sweep loop: whenever the picture is steady enough to be sharp, find the cards
// in the frame (OpenCV, see cardDetector), straighten each one and read its title
// exactly like a card held in the frame. Cards are followed from frame to frame
// (see sweep.ts) and each one is reported once. Only cards worth reading are read:
// not the ones already counted, which are known by where they lie, and not the ones
// too small or too blurred for the letters to come out. Works best with cards lying
// apart on a plain surface. In the app the phone reads the whole frame at once
// (see readFrameText), with everything below the titles of the cards found painted over:
// its time goes by the lines of text. Most titles are known from that, only the others are
// read card by card, and cards whose outline was not found are followed by their title. A card read once but not counted after a moment is offered
// to the player to add by hand (see SweepState.pending and accept).
//
// Cards of a set whose pictures are known (the allowed sets, see setRecognizer) are
// recognised by their picture before any text is read: those the recogniser is sure of
// need no reading at all, are painted over for the whole-frame read, and come with their
// printing. A card recognised very clearly counts in the first frame it is seen in, so the
// player can move on at once; otherwise two frames have to agree, as with titles.

export interface SweepBox {
  key: string
  /** card: found, name not read. seen: name read once. counted: in the scan list. */
  state: 'card' | 'seen' | 'counted'
  name?: string
  /** What the OCR read on the title, for the debug view. */
  text?: string
  /** How much the card looks like the closest card of the set, and like the next one (see setRecognizer), for the debug view. */
  picture?: { score: number, runnerUp: number, instant: boolean }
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
  /** Of that, for the phone to read the whole frame (in the app only). */
  frameTextMs?: number
  /** Of that, for comparing the cards' pictures with the set's (see setRecognizer). */
  pictureMs?: number
}

export interface SweepLoopOptions {
  video: HTMLVideoElement
  names: NameIndex
  /** The set the player is scanning, once its names are loaded; null otherwise. */
  set?: () => SetIndex | null
  /** The picture recogniser of the set being scanned, once loaded; null when the set has none. */
  pictures?: () => SetRecognizer | null
  onHit: (hit: ScanHit) => PrintingSearch | void
  onState?: (state: SweepState) => void
}

const TICK_MS = 120
/** Longest side of the frame handed to the detection: the camera's full picture, so titles keep every pixel they have. */
const MAX_SIDE = 4096
/** Longest side of the frame the phone reads at once: plenty for titles, and quick to hand over. */
const TEXT_SIDE = 2560
/** The title lies in this upper share of a card; the rest is painted over before the phone reads the frame. */
const TITLE_ZONE = 0.125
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
/**
 * A card recognised by its picture is told to the tracker like a title read nearly
 * perfectly, but not as a card of the set: it then counts on the second frame that agrees.
 */
const PICTURE_SIGHTING = { cost: 0.05, margin: 0 }
/**
 * One recognised so clearly that a single look is enough (INSTANT_SCORE in cardIndex) is
 * told like a perfect read of a card of the set: it counts at once.
 */
const INSTANT_SIGHTING = { cost: 0, margin: 1, inSet: true }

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

/** Where a point lies on a card, as shares of its width and height from the top left corner. */
function positionOnCard(card: DetectedCard, point: { x: number, y: number }) {
  const [origin, right, , down] = card.points as [DetectedCard['points'][number], DetectedCard['points'][number], DetectedCard['points'][number], DetectedCard['points'][number]]
  const ax = right.x - origin.x
  const ay = right.y - origin.y
  const bx = down.x - origin.x
  const by = down.y - origin.y
  const px = point.x - origin.x
  const py = point.y - origin.y
  const area = ax * by - ay * bx || 1
  return { u: (px * by - py * bx) / area, v: (ax * py - ay * px) / area }
}

export function createSweepLoop(options: SweepLoopOptions) {
  const tracker = createSweepTracker()
  let running = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let previous: Uint8Array | null = null
  let boxes: SweepBox[] = []
  let boxesAt = 0
  let readMs: number | undefined
  let frameTextMs: number | undefined
  let pictureMs: number | undefined
  let lastMotion = 0
  /** The printing of each card read but not counted yet, by its track, in case the player adds it by hand. */
  const previewPrinting = new Map<number, PrintingResult>()

  const signatureCanvas = document.createElement('canvas')
  const frameCanvas = document.createElement('canvas')
  const textCanvas = document.createElement('canvas')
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
    options.onState?.({ phase, motion, boxes, pending, readMs, frameTextMs, pictureMs })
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

  /**
   * The card titles in the frame, where the phone can read it as a whole; positions in frame
   * pixels. Cards known by their picture already are painted over entirely: they need no reading.
   */
  async function readFrameTitles(detected: DetectedCard[], known: ReadonlySet<DetectedCard>): Promise<TitleDetection[]> {
    const started = performance.now()
    const shrink = Math.min(1, TEXT_SIDE / Math.max(frameCanvas.width, frameCanvas.height))
    const size = { x: 0, y: 0, w: frameCanvas.width, h: frameCanvas.height }
    const lines = await readFrameText(() => {
      const context = drawRegion(frameCanvas, size, textCanvas, size.w * shrink, size.h * shrink)
      context.fillStyle = '#808080'
      for (const card of detected) {
        const [topLeft, topRight, bottomRight, bottomLeft] = card.points as [DetectedCard['points'][number], DetectedCard['points'][number], DetectedCard['points'][number], DetectedCard['points'][number]]
        const zone = known.has(card) ? 0 : TITLE_ZONE
        const below = (top: typeof topLeft, bottom: typeof topLeft) => ({ x: top.x + (bottom.x - top.x) * zone, y: top.y + (bottom.y - top.y) * zone })
        context.beginPath()
        for (const point of [below(topLeft, bottomLeft), below(topRight, bottomRight), bottomRight, bottomLeft]) {
          context.lineTo(point.x * shrink, point.y * shrink)
        }
        context.fill()
      }
      return textCanvas
    })
    if (!lines) {
      frameTextMs = undefined
      return []
    }
    frameTextMs = Math.round(performance.now() - started)
    return findTitles(lines, options.names, options.set?.() ?? null).map((title) => ({
      ...title,
      letterHeight: title.letterHeight / shrink,
      box: { x0: title.box.x0 / shrink, y0: title.box.y0 / shrink, x1: title.box.x1 / shrink, y1: title.box.y1 / shrink },
    }))
  }

  /** A card known by its title alone, cut out where it should lie. */
  function cardOfTitle(title: TitleDetection): DetectedCard {
    const rect = cardFromTitle(title)
    const { card: canvas, cardContext } = readCanvasesFor(0)
    drawRegion(frameCanvas, rect, canvas, DETECTED_CARD_WIDTH, DETECTED_CARD_HEIGHT)
    const { x, y, w, h } = rect
    return {
      points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }],
      image: cardContext.getImageData(0, 0, DETECTED_CARD_WIDTH, DETECTED_CARD_HEIGHT),
      sharpness: 0,
    }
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
    const detected = await detectCards(frame)
    if (!running) return

    // By their pictures first (a set whose pictures are known): quick, and the printing comes with it.
    const recognizer = options.pictures?.() ?? null
    const lookOf = new Map<DetectedCard, PictureLook>()
    pictureMs = undefined
    if (recognizer) {
      const lookStarted = performance.now()
      const looks = await Promise.all(detected.map((card) => recognizer.lookAtCard(card.image).catch(() => null)))
      if (!running) return
      detected.forEach((card, index) => {
        if (looks[index]) lookOf.set(card, looks[index]!)
      })
      pictureMs = Math.round(performance.now() - lookStarted)
    }
    const byPicture = new Set(detected.filter((card) => lookOf.get(card)?.sure))

    const titles = await readFrameTitles(detected, byPicture)
    if (!running) return
    // Each title belongs to the card it lies on; other text on a card is not a title.
    const titleOf = new Map<DetectedCard, TitleDetection>()
    const outside = titles.filter((title) => {
      const center = titleCenter(title)
      let onCard = false
      for (const card of detected) {
        const { u, v } = positionOnCard(card, center)
        if (u < -0.05 || u > 1.05 || v < -0.05 || v > 1.05) continue
        onCard = true
        if (v <= TITLE_ZONE && title.cost < (titleOf.get(card)?.cost ?? Infinity)) titleOf.set(card, title)
      }
      return !onCard
    })
    const loose = new Map(looseTitles(outside, frameCanvas.width, frameCanvas.height).map((title) => [cardOfTitle(title), title]))
    for (const [card, title] of loose) titleOf.set(card, title)
    const cards = [...detected, ...loose.keys()]
    const quads = cards.map(quadOf)
    let trackOf: SweepTrack[] = [...tracker.beginFrame(quads, Date.now())]

    // Cards lying at even spacing look the same after the picture moved by one spacing:
    // a card placed on a known track has to look like that card, or no placement is trusted.
    const { card: checkCanvas, cardContext: checkContext } = readCanvasesFor(0)
    const pictures = cards.map((card) => {
      checkContext.putImageData(card.image, 0, 0)
      return cardFeature(checkCanvas, 0, 0, DETECTED_CARD_WIDTH, DETECTED_CARD_HEIGHT)
    })
    const likeness = cards.map((card, index) => {
      const known = trackOf[index]!.picture
      return known && !loose.has(card) ? compareCards(known, pictures[index]!) : undefined
    })
    // Cards known by their title alone are cut out too roughly for that: there the names have to agree, mostly.
    const named = cards.filter((card, index) => loose.has(card) && trackOf[index]!.name !== null)
    const renamed = named.filter((card) => trackOf[cards.indexOf(card)]!.name !== loose.get(card)!.name)
    if (likeness.some((value) => value !== undefined && value < SAME_CARD) || renamed.length * 2 > named.length) {
      trackOf = [...tracker.distrust(Date.now())]
    }
    trackOf.forEach((track, index) => {
      if (!loose.has(cards[index]!)) track.picture = pictures[index]
    })

    // Which cards to read: not the counted ones, nor those too small or blurred. Cards read
    // once already come first (a second reading counts them), then the sharpest.
    const skipped = new Map<DetectedCard, SweepBox['skipped']>()
    const readable: number[] = []
    cards.forEach((card, index) => {
      if (trackOf[index]!.counted) skipped.set(card, 'counted')
      else if (byPicture.has(card)) return // Known by its picture.
      else if (titleOf.has(card)) return // Read with the whole frame.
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
    const sightings: Array<{ index: number, sighting: SweepSighting }> = []
    cards.forEach((card, index) => {
      if (byPicture.has(card) && !trackOf[index]!.counted) {
        const look = lookOf.get(card)!
        sightings.push({ index, sighting: { ...quads[index]!, name: look.result.name, ...(look.instant ? INSTANT_SIGHTING : PICTURE_SIGHTING) } })
        return
      }
      const title = titleOf.get(card)
      if (!title || trackOf[index]!.counted) return
      textOf.set(card, title.name)
      const { name, cost, margin, inSet } = title
      sightings.push({ index, sighting: { ...quads[index]!, name, cost, margin, inSet, loose: loose.has(card) } })
    })
    results.forEach((result, slot) => {
      const index = reading[slot]!
      textOf.set(cards[index]!, result.text)
      if (!result.match) return
      sightings.push({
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
    sightings.sort((left, right) => left.sighting.cost - right.sighting.cost)
    const now = Date.now()
    const countedNow: Array<{ track: SweepTrack, card: DetectedCard }> = []
    /** The printing of a card by the set's pictures: the one recognised, or the one of the name read that looks most like it. */
    const printingOf = (card: DetectedCard, name: string) => {
      const look = lookOf.get(card)
      return byPicture.has(card) && look!.result.name === name ? look!.result : recognizer?.printingOf(name, look) ?? undefined
    }
    for (const { index, sighting } of sightings) {
      const { track, counted } = tracker.sight(index, sighting, now)
      trackOf[index] = track
      if (counted) {
        countedNow.push({ track, card: cards[index]! })
        previewPrinting.delete(track.id)
      } else if (!track.counted) {
        // Not counted yet: keep how it looks, in case the player adds it by hand.
        track.preview = { thumbnail: thumbnailOf(cards[index]!), feature: pictures[index]! }
        const printing = track.name ? printingOf(cards[index]!, track.name) : undefined
        if (printing) previewPrinting.set(track.id, printing)
        else previewPrinting.delete(track.id)
      }
    }
    tracker.endFrame(now)

    const { card: cardCanvas, cardContext } = readCanvasesFor(0)
    for (const { track, card } of countedNow) {
      const title = loose.get(card)
      cardContext.putImageData(card.image, 0, 0)
      drawRegion(cardCanvas, WHOLE_CARD, thumbCanvas, 200, (200 * DETECTED_CARD_HEIGHT) / DETECTED_CARD_WIDTH)
      // Known by the set's pictures: the printing comes with the card, nothing is read or looked up.
      const printing = printingOf(card, track.name!)
      const hit: ScanHit = {
        name: track.name!,
        thumbnail: thumbCanvas.toDataURL('image/jpeg', 0.72),
        // The card is cut out exactly: one picture is enough for the comparison. Not so from its title alone.
        features: title
          ? cardCandidates(title).map((rect) => cardFeature(frameCanvas, rect.x, rect.y, rect.w, rect.h))
          : [cardFeature(cardCanvas, 0, 0, DETECTED_CARD_WIDTH, DETECTED_CARD_HEIGHT)],
        ...(printing ? { printing } : {}),
      }
      // The player hears of the card at once; its bottom line (small in a frame with several
      // cards) is tried once after that, then the printing is decided by picture.
      const search = options.onHit(hit)
      if (printing) {
        search?.close()
        continue
      }
      if (title) {
        search?.close()
        continue
      }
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
        picture: lookOf.has(card) ? { score: lookOf.get(card)!.score, runnerUp: lookOf.get(card)!.runnerUp, instant: lookOf.get(card)!.instant } : undefined,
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
      const printing = previewPrinting.get(id)
      previewPrinting.delete(id)
      const search = options.onHit({ name: track.name!, thumbnail: track.preview.thumbnail, features: [track.preview.feature], ...(printing ? { printing } : {}) })
      search?.close()
      const key = `track-${id}`
      boxes = boxes.map((box) => (box.key === key ? { ...box, state: 'counted' } : box))
      report('waiting', lastMotion)
      return true
    },
    /** Forgets which cards were seen: everything in view counts again. */
    reset() {
      tracker.reset()
      previewPrinting.clear()
      boxes = []
    },
    get running() {
      return running
    },
  }
}

export type SweepLoop = ReturnType<typeof createSweepLoop>
