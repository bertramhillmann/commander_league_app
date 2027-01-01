import { ENTRY_SIZE, INDEX_VERSION, SAME_PICTURE, SURE_SCORE } from './cardIndex'
import { CARD_ASPECT, type Rect } from './frames'
import { createPictureEngine, type PictureReply, type PictureRequest } from './pictureLook'
import type { PrintingMethod, PrintingResult } from './printingSearch'
import { readStored, writeStored } from './storage'
import type { CardPicturesRequest, CardPicturesResponse } from '~/workers/cardPictures.worker'

// Recognising the cards of one set by their picture, on the device: for the sets players
// open their starting display from, the pictures of every card are kept on our side
// (assets/img/cards) and shipped as a small index per set (public/scanner/sets, made by
// scripts/buildCardIndex.mjs). A card held up is compared with those pictures; what comes
// out is the card and its printing at once. No title is read and nothing is looked up, so
// a scan takes a few tenths of a second and does not depend on the connection.
//
// The scanner's loops ask the recogniser first and read the title only when it is not
// sure (a card that is not in the set, a picture too poor): see scanLoop.ts, sweepLoop.ts.

/** A card of the set, as its index file tells it. */
export interface IndexedCard {
  id: string
  name: string
  set: string
  setName: string
  /** Collector number. */
  cn: string
  /** Scryfall's image of the card (its front), for the scan list. */
  image?: string
}

/** What one look at the camera's picture found. */
export interface PictureLook {
  /** The card most like the picture, as a printing ready for the scan list. */
  result: PrintingResult
  /** The card is that one for sure; otherwise it is only the closest. */
  sure: boolean
  /** So clearly that one that a second look to confirm it is not needed. */
  instant: boolean
  score: number
  /** The score of the closest card of another name. */
  runnerUp: number
  /** How long the look took. */
  ms: number
  /** The closest cards, best first, each printing once. */
  candidates: Array<{ card: IndexedCard, score: number }>
}

export interface SetRecognizer {
  /** The booster set's code. */
  code: string
  /** Pictures in the index (cards, printings and faces). */
  pictures: number
  /** Looks for a card held in the scanner's guide; guide is its place in the source, in the source's pixels. */
  lookInGuide: (source: CanvasImageSource & { videoWidth?: number, videoHeight?: number, width?: number, height?: number }, guide: Rect) => Promise<PictureLook | null>
  /** Looks at a card straightened by its outline (see cardDetector). */
  lookAtCard: (image: ImageData) => Promise<PictureLook | null>
  /**
   * The printing of a card known by its name (its title was read), within this set: by
   * the look at its picture when the set has several printings of it. Null when the set
   * has no card of that name.
   */
  printingOf: (name: string, look?: PictureLook | null) => PrintingResult | null
  dispose: () => void
}

interface SetManifest {
  version: number
  entrySize: number
  sets: Record<string, { name: string, cards: number, pictures: number, hash: string }>
}

interface SetFile {
  version: number
  set: string
  name: string
  cards: IndexedCard[]
  /** Per picture of the index: which card, and which of its faces. */
  pictures: Array<[number, number]>
}

interface StoredSet {
  version: number
  hash: string
  file: SetFile
  bytes: ArrayBuffer
}

const INDEX_URL = '/scanner/sets'
// Codes Windows keeps for devices (Conflux is "con") are stored with an underscore: no file can
// have such a name there (scripts/cardIndexData.mjs, indexFileStem).
const indexFileStem = (code: string) => /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(code) ? `${code}_` : code
/** The guide is looked at this wide, with this much of the picture around it (a share of its width). */
const GUIDE_WIDTH = 200
const GUIDE_MARGIN = 0.14
/** A worker that has not loaded the set after this long is given up: the page compares the pictures itself. */
const WORKER_LOAD_MS = 8000

// ── The set's index ──────────────────────────────────────────────────────────

/** The set's index, from the device's copy when it is still the server's, else from the server. Null when the set has none. */
async function loadSet(code: string): Promise<StoredSet | null> {
  const key = `set-index:${code}`
  const stored = await readStored<StoredSet>(key)
  const usable = stored?.version === INDEX_VERSION && stored.bytes.byteLength === stored.file.pictures.length * ENTRY_SIZE ? stored : null

  let manifest: SetManifest
  try {
    manifest = await $fetch<SetManifest>(`${INDEX_URL}/index.json`, { cache: 'no-cache' })
  } catch {
    // No connection: the device's copy does, if there is one.
    return usable
  }
  // Built for another way of describing pictures than this page knows (a deploy in between): not comparable.
  if (manifest?.version !== INDEX_VERSION || manifest.entrySize !== ENTRY_SIZE) return null
  const listed = manifest.sets?.[code]
  if (!listed) return null
  if (usable?.hash === listed.hash) return usable

  const [file, bytes] = await Promise.all([
    $fetch<SetFile>(`${INDEX_URL}/${indexFileStem(code)}.json`, { query: { v: listed.hash } }),
    $fetch<ArrayBuffer>(`${INDEX_URL}/${indexFileStem(code)}.bin`, { query: { v: listed.hash }, responseType: 'arrayBuffer' }),
  ])
  if (file.version !== INDEX_VERSION || bytes.byteLength !== file.pictures.length * ENTRY_SIZE) {
    throw new Error(`The picture index of ${code} does not fit its card list`)
  }
  const fresh: StoredSet = { version: INDEX_VERSION, hash: listed.hash, file, bytes }
  void writeStored(key, fresh)
  return fresh
}

// ── Comparing, in a worker ───────────────────────────────────────────────────

interface Engine {
  look: (request: PictureRequest) => Promise<PictureReply | null>
  dispose: () => void
}

/** The page compares the pictures itself: where workers do not start. */
function pageEngine(bytes: ArrayBuffer, groups: Int32Array): Engine {
  const engine = createPictureEngine(new Int8Array(bytes), groups)
  return { look: async (request) => engine.look(request), dispose() {} }
}

function workerEngine(bytes: ArrayBuffer, groups: Int32Array): Promise<Engine> {
  return new Promise<Engine>((resolve, reject) => {
    const worker = new Worker(new URL('../../workers/cardPictures.worker.ts', import.meta.url), { type: 'module' })
    let nextId = 1
    let loaded = false
    const waiting = new Map<number, { resolve: (reply: PictureReply | null) => void, reject: (error: Error) => void }>()
    const fail = (error: Error) => {
      for (const request of waiting.values()) request.reject(error)
      waiting.clear()
      if (!loaded) {
        clearTimeout(timer)
        worker.terminate()
        reject(error)
      }
    }
    const timer = setTimeout(() => fail(new Error('The picture worker did not start')), WORKER_LOAD_MS)

    worker.onerror = (event) => fail(new Error(event.message || 'The picture worker failed'))
    worker.onmessage = (event: MessageEvent<CardPicturesResponse>) => {
      const message = event.data
      if (message.type === 'loaded') {
        loaded = true
        clearTimeout(timer)
        resolve({
          look: (request) => new Promise((done, failed) => {
            const id = nextId++
            waiting.set(id, { resolve: done, reject: failed })
            worker.postMessage({ type: 'look', id, request } satisfies CardPicturesRequest, [request.pixels.buffer])
          }),
          dispose() {
            worker.terminate()
            for (const request of waiting.values()) request.reject(new Error('The picture recognition stopped'))
            waiting.clear()
          },
        })
      } else if (message.type === 'looked') {
        waiting.get(message.id)?.resolve(message.reply)
        waiting.delete(message.id)
      } else if (message.id === 0) {
        fail(new Error(message.message))
      } else {
        waiting.get(message.id)?.reject(new Error(message.message))
        waiting.delete(message.id)
      }
    }
    // A copy goes to the worker: the page keeps the index in case the worker does not start.
    const copy = bytes.slice(0)
    worker.postMessage({ type: 'load', id: 0, bytes: copy, groups } satisfies CardPicturesRequest, [copy])
  })
}

// ── The recogniser ───────────────────────────────────────────────────────────

function toResult(card: IndexedCard, method: PrintingMethod, exact: boolean, score?: number, runnerUp?: number): PrintingResult {
  return {
    name: card.name,
    printing: { id: card.id, set: card.set, ...(card.cn ? { collectorNumber: card.cn } : {}) },
    setName: card.setName,
    imageUrl: card.image ?? null,
    exact,
    method,
    ...(score !== undefined ? { score } : {}),
    ...(runnerUp !== undefined ? { runnerUp } : {}),
  }
}

/**
 * The recogniser of a set's cards, ready to look. Null when the set has no picture
 * index (sets not out yet have none): its cards are read by their title as before.
 * Throws when the index should be there but could not be loaded.
 */
export async function loadSetRecognizer(code: string): Promise<SetRecognizer | null> {
  if (!import.meta.client) return null
  const set = await loadSet(code.toLowerCase())
  if (!set) return null
  const { cards, pictures } = set.file

  // Pictures of one name (other printings, the other face) are the same card to the comparison.
  const groupIds = new Map<string, number>()
  const groups = Int32Array.from(pictures, ([card]) => {
    const name = cards[card]!.name
    if (!groupIds.has(name)) groupIds.set(name, groupIds.size)
    return groupIds.get(name)!
  })
  const byName = new Map<string, number[]>()
  cards.forEach((card, index) => byName.set(card.name, [...(byName.get(card.name) ?? []), index]))

  let engine: Engine
  try {
    engine = await workerEngine(set.bytes, groups)
  } catch (error) {
    console.warn('[Scanner] Pictures are compared on the page, the worker did not start', error)
    engine = pageEngine(set.bytes, groups)
  }

  const canvas = document.createElement('canvas')

  function toLook(reply: PictureReply | null): PictureLook | null {
    const best = reply?.matches[0]
    if (!reply || !best) return null
    // Each printing once, by its best picture.
    const seen = new Set<number>()
    const candidates: PictureLook['candidates'] = []
    for (const match of reply.matches) {
      const cardIndex = pictures[match.entry]![0]
      if (seen.has(cardIndex)) continue
      seen.add(cardIndex)
      candidates.push({ card: cards[cardIndex]!, score: match.score })
    }
    // Printings that look the same cannot be told apart: the first of the set (its regular one) is taken as a guess.
    const same = [best.entry, ...reply.alike].map((entry) => pictures[entry]![0])
    const chosen = Math.min(...same)
    const exact = same.every((cardIndex) => cardIndex === chosen)
    return {
      result: toResult(cards[chosen]!, 'image', exact, best.score, reply.runnerUp),
      sure: reply.sure,
      instant: reply.instant,
      score: best.score,
      runnerUp: reply.runnerUp,
      ms: reply.ms,
      candidates,
    }
  }

  return {
    code: set.file.set,
    pictures: pictures.length,

    async lookInGuide(source, guide) {
      const sourceWidth = source.videoWidth || source.width || 0
      const sourceHeight = source.videoHeight || source.height || 0
      if (!sourceWidth || !sourceHeight || guide.w <= 0) return null
      // The guide and some of the picture around it: a card is often held a little outside.
      const margin = guide.w * GUIDE_MARGIN
      const left = Math.max(0, guide.x - margin)
      const top = Math.max(0, guide.y - margin)
      const right = Math.min(sourceWidth, guide.x + guide.w + margin)
      const bottom = Math.min(sourceHeight, guide.y + guide.w / CARD_ASPECT + margin)
      if (right - left < guide.w / 2 || bottom - top < guide.w / 2) return null
      const scale = GUIDE_WIDTH / guide.w
      canvas.width = Math.max(1, Math.round((right - left) * scale))
      canvas.height = Math.max(1, Math.round((bottom - top) * scale))
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.drawImage(source, left, top, right - left, bottom - top, 0, 0, canvas.width, canvas.height)
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      return toLook(await engine.look({
        kind: 'guide',
        width: canvas.width,
        height: canvas.height,
        pixels,
        guide: { x: (guide.x - left) * scale, y: (guide.y - top) * scale, w: GUIDE_WIDTH },
      }))
    },

    async lookAtCard(image) {
      // A copy: the pixels go over to the worker, and the loop still draws the card afterwards.
      return toLook(await engine.look({ kind: 'outline', width: image.width, height: image.height, pixels: image.data.slice() }))
    },

    printingOf(name, look) {
      const own = byName.get(name)
      if (!own?.length) return null
      if (own.length === 1) return toResult(cards[own[0]!]!, 'set', true)
      const seen = (look?.candidates ?? []).filter((candidate) => candidate.card.name === name)
      const best = seen[0]
      // The picture does not look like any printing of the card much: the set's first one, as a guess.
      if (!best || best.score < SURE_SCORE) return toResult(cards[own[0]!]!, 'set', false, best?.score)
      const close = seen.filter((candidate) => best.score - candidate.score < SAME_PICTURE)
      if (close.length === 1) return toResult(best.card, 'image', true, best.score, seen[1]?.score)
      const first = own.map((index) => cards[index]!).find((card) => close.some((candidate) => candidate.card.id === card.id))!
      return toResult(first, 'set', false, best.score, seen[1]?.score)
    },

    dispose() {
      engine.dispose()
    },
  }
}
