import { readText } from './ocr'
import { isConfident, matchKey, matchTitle, type NameIndex, type SetIndex } from './cardNames'
import { parseCollectorLines } from './collector'
import { cardRectInVideo, collectorImage, difference, signature, titleImage, drawRegion, CARD_ASPECT } from './frames'
import { cardFeature, type CardFeature } from './imageMatch'
import { COLLECTOR_WINDOW_MS, type PrintingSearch } from './printingSearch'

// The scanner's loop: look at the card guide a few times a second; once the picture
// holds still, read the title bar, match it to a card name, and accept the card when
// two readings agree. While the card stays in view, its bottom line (set code and
// collector number) is read for a short while to find the exact printing. Then the
// loop waits until the card leaves the guide before reading the next one, so a card
// held up for a while counts once and cards can be scanned one after another
// without touching the screen. A name read clearly once but not confirmed after a
// moment is offered to the player to add by hand (see ScanState.candidate, accept).

export interface ScanHit {
  name: string
  /** A small picture of the card as the camera saw it. */
  thumbnail: string
  /**
   * The card as tiny color grids, to compare with printing images. Several when
   * the card's outline is only estimated (sweep): slightly shifted and scaled crops.
   */
  features: CardFeature[]
}

/**
 * searching: no steady card in the guide yet. reading: the OCR is at work.
 * waiting: a card was just scanned; it has to leave the guide first.
 */
export type ScanPhase = 'searching' | 'reading' | 'waiting'

export interface ScanState {
  phase: ScanPhase
  /** How much the picture changed since the last look, 0 to 255. */
  motion: number
  /** The last text read and the name it matched, for the debug line. */
  text?: string
  match?: string
  cost?: number
  /** How long reading the title took, for tuning. */
  readMs?: number
  /** A name read but not confirmed yet, and since when: the player may add it by hand. */
  candidate?: { name: string, since: number }
}

export interface ScanLoopOptions {
  video: HTMLVideoElement
  guide: HTMLElement
  names: NameIndex
  /** The set the player is scanning, once its names are loaded; null otherwise. */
  set?: () => SetIndex | null
  /** A card was recognised. Return its printing search to receive bottom-line readings. */
  onHit: (hit: ScanHit) => PrintingSearch | void
  onState?: (state: ScanState) => void
}

const TICK_MS = 120
/** Picture change below which the card counts as held still (mean brightness difference). */
const STEADY = 9
/** Change from the scanned card's picture that means it left the guide. */
const GONE = 24
/** A card of the set the player is scanning counts on one reading this good. */
const IN_SET_COST = 0.15

/** A name read clearly once, waiting for a second reading, with what the hit needs if the player adds it by hand. */
interface Candidate {
  name: string
  since: number
  thumbnail: string
  feature: CardFeature
  picture: Uint8Array
}

export function createScanLoop(options: ScanLoopOptions) {
  let running = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let previous: Uint8Array | null = null
  /** The picture of the card just scanned; null while looking for the next card. */
  let scanned: Uint8Array | null = null
  let scannedAt = 0
  /** The printing search of the card just scanned, while its bottom line may still be read. */
  let search: PrintingSearch | null = null
  let goneFrames = 0
  let votes: string[] = []
  let candidate: Candidate | null = null

  const signatureCanvas = document.createElement('canvas')
  const titleCanvas = document.createElement('canvas')
  const collectorCanvas = document.createElement('canvas')
  const cardCanvas = document.createElement('canvas')

  function report(state: ScanState) {
    options.onState?.(candidate ? { ...state, candidate: { name: candidate.name, since: candidate.since } } : state)
  }

  function endSearch() {
    search?.close()
    search = null
  }

  /** The card is recognised: tell the scanner, and wait for it to leave the guide. */
  function hit(name: string, thumbnail: string, feature: CardFeature, picture: Uint8Array) {
    endSearch()
    scanned = picture
    scannedAt = Date.now()
    votes = []
    candidate = null
    search = options.onHit({ name, thumbnail, features: [feature] }) ?? null
  }

  async function step() {
    const { video, guide } = options
    if (document.hidden || video.readyState < 2) return
    const card = cardRectInVideo(video, guide)
    if (!card) return

    const current = signature(video, card, signatureCanvas)
    const motion = previous ? difference(current, previous) : 255
    previous = current

    if (scanned) {
      const present = difference(current, scanned) <= GONE
      goneFrames = present ? 0 : goneFrames + 1
      if (goneFrames >= 2) {
        endSearch()
        scanned = null
        goneFrames = 0
        votes = []
      } else {
        // The card is still there: read its bottom line while there is time.
        if (search && Date.now() - scannedAt >= COLLECTOR_WINDOW_MS) endSearch()
        if (search && present && motion <= STEADY * 1.5) {
          collectorImage(video, card, collectorCanvas)
          const reading = await readText(collectorCanvas, 'collector').catch(() => null)
          if (!running || !search) return
          const info = reading ? parseCollectorLines(reading.text) : {}
          if (info.set && search.collector(info)) endSearch()
        }
        return report({ phase: 'waiting', motion })
      }
    }

    if (motion > STEADY) {
      if (motion > GONE) {
        votes = []
        candidate = null
      }
      return report({ phase: 'searching', motion })
    }

    // Cut everything out of this one frame now: the video moves on while the OCR works.
    titleImage(video, card, titleCanvas)
    drawRegion(video, card, cardCanvas, 200, 200 / CARD_ASPECT)
    report({ phase: 'reading', motion })

    const started = performance.now()
    const title = await readText(titleCanvas, 'title')
    if (!running) return
    const readMs = Math.round(performance.now() - started)
    const match = matchTitle(title.text, options.names, options.set?.() ?? null)
    report({ phase: 'reading', motion, text: title.text, match: match?.name, cost: match?.cost, readMs })
    if (!isConfident(match)) {
      votes = []
      return
    }

    votes = [...votes, match.name].slice(-3)
    const agreeing = votes.filter((name) => name === match.name).length
    // One clean read of a longer name is enough, or a good read of a card of the set
    // being scanned; otherwise two readings have to agree.
    const sure = agreeing >= 2
      || (match.cost === 0 && title.confidence >= 75 && matchKey(match.name).length >= 6)
      || (match.inSet && match.cost <= IN_SET_COST)
    const thumbnail = cardCanvas.toDataURL('image/jpeg', 0.72)
    const feature = cardFeature(cardCanvas, 0, 0, cardCanvas.width, cardCanvas.height)
    if (!sure) {
      // Read once: offered to the player meanwhile, counted from the first reading.
      candidate = { name: match.name, since: candidate?.name === match.name ? candidate.since : Date.now(), thumbnail, feature, picture: current }
      return report({ phase: 'reading', motion, text: title.text, match: match.name, cost: match.cost, readMs })
    }

    hit(match.name, thumbnail, feature, current)
    report({ phase: 'waiting', motion, text: title.text, match: match.name, cost: match.cost, readMs })
  }

  // Each start begins a new run; a step still waiting for the OCR from an earlier
  // run ends there instead of carrying on beside the new one.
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
      endSearch()
    },
    /** Reads the card in the guide again, even if it was just scanned (another copy). */
    rearm() {
      endSearch()
      scanned = null
      goneFrames = 0
      votes = []
      candidate = null
    },
    /** Adds the card read but not confirmed (see ScanState.candidate) on the player's word. False when there is none. */
    accept() {
      if (!candidate || scanned) return false
      hit(candidate.name, candidate.thumbnail, candidate.feature, candidate.picture)
      report({ phase: 'waiting', motion: 0 })
      return true
    },
    get running() {
      return running
    },
  }
}

export type ScanLoop = ReturnType<typeof createScanLoop>
