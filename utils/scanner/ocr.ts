import type { Worker as OcrWorker } from 'tesseract.js'

// In-browser OCR for the card scanner. tesseract.js runs in its own Web Worker;
// every file it loads comes from public/ocr (see scripts/copyOcrAssets.mjs), never
// a CDN, so the same code works in the packaged Android/iOS app and offline.
// The engine is loaded on first use only: about 7 MB, which the browser caches
// (the language data in IndexedDB), so only the first scan waits for it.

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

let workerPromise: Promise<OcrWorker> | null = null
let currentMode: OcrMode | null = null

function assetUrl(path: string) {
  return new URL(path, window.location.href).href
}

/** The shared OCR worker, created on first call. */
export function loadOcr(onProgress?: (status: string, progress: number) => void): Promise<OcrWorker> {
  if (!import.meta.client) return Promise.reject(new Error('OCR runs in the browser only'))
  workerPromise ??= (async () => {
    const { createWorker, OEM } = await import('tesseract.js')
    currentMode = null
    return await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: assetUrl('/ocr/worker.min.js'),
      corePath: assetUrl('/ocr/core'),
      langPath: assetUrl('/ocr/lang'),
      gzip: true,
      logger: onProgress ? (message) => onProgress(message.status, message.progress) : undefined,
    })
  })().catch((error) => {
    workerPromise = null
    throw error
  })
  return workerPromise
}

async function workerFor(mode: OcrMode) {
  const worker = await loadOcr()
  if (currentMode !== mode) {
    await worker.setParameters(MODE_PARAMETERS[mode] as any)
    currentMode = mode
  }
  return worker
}

/** Reads the text of a prepared image (see utils/scanner/frames.ts). */
export async function readText(image: HTMLCanvasElement, mode: OcrMode): Promise<OcrResult> {
  const worker = await workerFor(mode)
  const { data } = await worker.recognize(image)
  return { text: data.text.trim(), confidence: data.confidence }
}


/** Frees the worker and its memory (e.g. when the scanner closes on a phone). */
export async function disposeOcr() {
  const pending = workerPromise
  workerPromise = null
  currentMode = null
  if (pending) await (await pending.catch(() => null))?.terminate()
}
