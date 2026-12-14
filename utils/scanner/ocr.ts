import type { Worker as OcrWorker } from 'tesseract.js'

// In-browser OCR for the card scanner. tesseract.js runs in its own Web Worker;
// every file it loads comes from public/ocr (see scripts/copyScannerAssets.mjs), never
// a CDN, so the same code works in the packaged Android/iOS app and offline.
// The engine is loaded on first use only: about 7 MB, which the browser caches
// (the language data in IndexedDB), so only the first scan waits for it.
//
// Sweep scanning reads several cards per frame, so on phones with the cores for it
// a second worker runs beside the first (see warmOcr); readText hands each reading
// to a free worker.

export type OcrStatus = 'idle' | 'loading' | 'ready' | 'error'

/** title: a card name, one line of letters. collector: the two small lines at the bottom left. */
export type OcrMode = 'title' | 'collector'

export interface OcrResult {
  text: string
  /** Tesseract's own confidence, 0 to 100. */
  confidence: number
}

/** A word's box in image pixels (used by text-based sweep scanning, see textSweep.ts). */
export interface OcrBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface OcrWord {
  text: string
  confidence: number
  bbox: OcrBox
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
// PSM values: 7 = a single line, 6 = a block of lines.
const MODE_PARAMETERS: Record<OcrMode, Record<string, string>> = {
  title: { tessedit_pageseg_mode: '7', tessedit_char_whitelist: LETTERS + " ',-" },
  collector: { tessedit_pageseg_mode: '6', tessedit_char_whitelist: LETTERS.slice(0, 26) + '0123456789/ ' },
}

/** Workers at most: each takes 50 to 80 MB; two already double the sweep's reading speed. */
const POOL_SIZE = import.meta.client && (navigator.hardwareConcurrency ?? 2) >= 4 ? 2 : 1

interface PooledWorker {
  worker: OcrWorker
  /** The parameters the worker is set to. */
  mode: OcrMode | null
  busy: boolean
}

let workerPromise: Promise<OcrWorker> | null = null
let extraPromise: Promise<void> | null = null
/** Counts disposals, so a worker that finishes loading after one is thrown away. */
let generation = 0
const pool: PooledWorker[] = []
const waiting: Array<{ resolve: (slot: PooledWorker) => void, reject: (error: Error) => void }> = []

function assetUrl(path: string) {
  return new URL(path, window.location.href).href
}

async function createOcrWorker(onProgress?: (status: string, progress: number) => void) {
  const { createWorker, OEM } = await import('tesseract.js')
  return await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: assetUrl('/ocr/worker.min.js'),
    corePath: assetUrl('/ocr/core'),
    langPath: assetUrl('/ocr/lang'),
    gzip: true,
    logger: onProgress ? (message) => onProgress(message.status, message.progress) : undefined,
  })
}

function addToPool(worker: OcrWorker) {
  const slot: PooledWorker = { worker, mode: null, busy: false }
  pool.push(slot)
  const next = waiting.shift()
  if (next) {
    slot.busy = true
    next.resolve(slot)
  }
}

/** The first OCR worker, created on first call. */
export function loadOcr(onProgress?: (status: string, progress: number) => void): Promise<OcrWorker> {
  if (!import.meta.client) return Promise.reject(new Error('OCR runs in the browser only'))
  workerPromise ??= (async () => {
    const own = generation
    const worker = await createOcrWorker(onProgress)
    if (own !== generation) {
      void worker.terminate()
      throw new Error('The OCR was closed while loading')
    }
    addToPool(worker)
    return worker
  })().catch((error) => {
    workerPromise = null
    throw error
  })
  return workerPromise
}

/** Starts the other workers of the pool (sweep scanning reads several cards at once). */
export function warmOcr(): Promise<void> {
  if (!import.meta.client) return Promise.resolve()
  extraPromise ??= (async () => {
    await loadOcr()
    const own = generation
    while (pool.length < POOL_SIZE) {
      const worker = await createOcrWorker()
      if (own !== generation) {
        void worker.terminate()
        return
      }
      addToPool(worker)
    }
  })().catch((error) => {
    // One worker still reads everything, only more slowly.
    console.warn('[Scanner] A second OCR worker could not start', error)
    extraPromise = null
  })
  return extraPromise
}

async function acquire(): Promise<PooledWorker> {
  await loadOcr()
  const free = pool.find((slot) => !slot.busy)
  if (free) {
    free.busy = true
    return free
  }
  return await new Promise<PooledWorker>((resolve, reject) => waiting.push({ resolve, reject }))
}

function release(slot: PooledWorker) {
  const next = waiting.shift()
  if (next) next.resolve(slot)
  else slot.busy = false
}

/** Reads the text of a prepared image (see utils/scanner/frames.ts). */
export async function readText(image: HTMLCanvasElement, mode: OcrMode): Promise<OcrResult> {
  const slot = await acquire()
  try {
    if (slot.mode !== mode) {
      await slot.worker.setParameters(MODE_PARAMETERS[mode] as any)
      slot.mode = mode
    }
    const { data } = await slot.worker.recognize(image)
    return { text: data.text.trim(), confidence: data.confidence }
  } finally {
    release(slot)
  }
}

/** Frees the workers and their memory (e.g. when the scanner closes on a phone). */
export async function disposeOcr() {
  generation++
  const pending = workerPromise
  workerPromise = null
  extraPromise = null
  const slots = pool.splice(0)
  for (const waiter of waiting.splice(0)) waiter.reject(new Error('The OCR was closed'))
  await Promise.all(slots.map((slot) => slot.worker.terminate()))
  if (pending && !slots.length) await (await pending.catch(() => null))?.terminate()
}
