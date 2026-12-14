// Finds the cards in a camera frame (sweep mode), in a worker running OpenCV.js
// (public/scanner/card-detect.worker.js). Each card comes back straightened at
// 488 x 680 pixels, ready to be read like a card held in the frame, with a measure
// of how sharp its title is.

export const DETECTED_CARD_WIDTH = 488
export const DETECTED_CARD_HEIGHT = 680

export interface DetectedCard {
  /** Corners in frame pixels: top left, top right, bottom right, bottom left. */
  points: Array<{ x: number, y: number }>
  /** The card, straightened. */
  image: ImageData
  /** Spread of the Laplacian over the title band: about 20 and up for readable letters, below 7 blurred. */
  sharpness: number
}

type WorkerReply =
  | { type: 'ready' }
  | { type: 'error', id?: number, message: string }
  | { type: 'result', id: number, cards: Array<{ points: DetectedCard['points'], buffer: ArrayBuffer, sharpness: number }> }

let worker: Worker | null = null
let readyPromise: Promise<void> | null = null
let nextId = 1
const pending = new Map<number, { resolve: (cards: DetectedCard[]) => void, reject: (error: Error) => void }>()

function startWorker() {
  const created = new Worker(new URL('/scanner/card-detect.worker.js', window.location.href).href)
  created.onmessage = (event: MessageEvent<WorkerReply>) => {
    const reply = event.data
    if (reply.type === 'result') {
      pending.get(reply.id)?.resolve(reply.cards.map((card) => ({
        points: card.points,
        image: new ImageData(new Uint8ClampedArray(card.buffer), DETECTED_CARD_WIDTH, DETECTED_CARD_HEIGHT),
        sharpness: card.sharpness,
      })))
      pending.delete(reply.id)
    } else if (reply.type === 'error' && reply.id !== undefined) {
      pending.get(reply.id)?.reject(new Error(reply.message))
      pending.delete(reply.id)
    }
  }
  return created
}

/** Loads OpenCV in the worker (about 3 MB compressed, cached by the browser). */
export function loadCardDetector(): Promise<void> {
  if (!import.meta.client) return Promise.reject(new Error('Card detection runs in the browser only'))
  readyPromise ??= new Promise<void>((resolve, reject) => {
    worker = startWorker()
    const onReady = (event: MessageEvent<WorkerReply>) => {
      if (event.data.type === 'ready') resolve()
      else if (event.data.type === 'error' && event.data.id === undefined) reject(new Error(event.data.message))
      else return
      worker?.removeEventListener('message', onReady)
    }
    worker.addEventListener('message', onReady)
    worker.onerror = (event) => reject(new Error(event.message || 'The card detection could not start'))
    worker.postMessage({ type: 'init' })
  }).catch((error) => {
    disposeCardDetector()
    throw error
  })
  return readyPromise
}

/** The cards in a frame (its pixels are handed over to the worker). */
export async function detectCards(frame: ImageData): Promise<DetectedCard[]> {
  await loadCardDetector()
  const id = nextId++
  return await new Promise<DetectedCard[]>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    worker!.postMessage({ type: 'detect', id, width: frame.width, height: frame.height, buffer: frame.data.buffer }, [frame.data.buffer])
  })
}

/** Stops the worker and frees OpenCV's memory (the scanner closed). */
export function disposeCardDetector() {
  worker?.terminate()
  worker = null
  readyPromise = null
  for (const request of pending.values()) request.reject(new Error('The card detection stopped'))
  pending.clear()
}
