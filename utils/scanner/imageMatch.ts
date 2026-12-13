import { readStored, writeStored } from './storage'

// Telling printings of a card apart by their picture, when the set code cannot be
// read: the camera's view of the card is compared with each printing's Scryfall image.
// Both are shrunk to a tiny color grid; differences in artwork, frame and border
// survive that, glare and noise mostly do not. Brightness and color cast of the
// camera are evened out by comparing with correlation instead of raw differences.

export const FEATURE_W = 20
export const FEATURE_H = 28
/** Trimmed off every edge: the camera guide never sits exactly on the card's edge. */
const TRIM = 0.04
/** Rows with the artwork (most of the difference between printings), compared on their own as well. */
const ART_ROWS = [Math.round(0.11 * FEATURE_H), Math.round(0.56 * FEATURE_H)] as const

/** RGB values of the tiny grid, row by row. */
export type CardFeature = Uint8ClampedArray

let workCanvas: HTMLCanvasElement | null = null
let midCanvas: HTMLCanvasElement | null = null

/** The tiny color grid of a card picture: the card lies at x, y with this width and height in the source. */
export function cardFeature(source: CanvasImageSource, x: number, y: number, width: number, height: number): CardFeature {
  workCanvas ??= document.createElement('canvas')
  midCanvas ??= document.createElement('canvas')
  // Two steps, so every source pixel counts (one big step skips pixels in some browsers).
  midCanvas.width = FEATURE_W * 4
  midCanvas.height = FEATURE_H * 4
  workCanvas.width = FEATURE_W
  workCanvas.height = FEATURE_H
  const mid = midCanvas.getContext('2d')!
  const out = workCanvas.getContext('2d', { willReadFrequently: true })!
  mid.imageSmoothingEnabled = out.imageSmoothingEnabled = true
  mid.imageSmoothingQuality = out.imageSmoothingQuality = 'high'
  mid.clearRect(0, 0, midCanvas.width, midCanvas.height)
  mid.drawImage(source, x + width * TRIM, y + height * TRIM, width * (1 - 2 * TRIM), height * (1 - 2 * TRIM), 0, 0, midCanvas.width, midCanvas.height)
  out.drawImage(midCanvas, 0, 0, FEATURE_W, FEATURE_H)
  const pixels = out.getImageData(0, 0, FEATURE_W, FEATURE_H).data
  const feature = new Uint8ClampedArray(FEATURE_W * FEATURE_H * 3)
  for (let index = 0; index < FEATURE_W * FEATURE_H; index++) {
    feature[index * 3] = pixels[index * 4]!
    feature[index * 3 + 1] = pixels[index * 4 + 1]!
    feature[index * 3 + 2] = pixels[index * 4 + 2]!
  }
  return feature
}

/** Correlation of two grids over some rows, per color channel, averaged: 1 is the same picture. */
function correlation(left: CardFeature, right: CardFeature, fromRow: number, toRow: number) {
  let total = 0
  for (let channel = 0; channel < 3; channel++) {
    let sumLeft = 0
    let sumRight = 0
    let count = 0
    for (let index = fromRow * FEATURE_W; index < toRow * FEATURE_W; index++) {
      sumLeft += left[index * 3 + channel]!
      sumRight += right[index * 3 + channel]!
      count++
    }
    const meanLeft = sumLeft / count
    const meanRight = sumRight / count
    let covariance = 0
    let varianceLeft = 0
    let varianceRight = 0
    for (let index = fromRow * FEATURE_W; index < toRow * FEATURE_W; index++) {
      const a = left[index * 3 + channel]! - meanLeft
      const b = right[index * 3 + channel]! - meanRight
      covariance += a * b
      varianceLeft += a * a
      varianceRight += b * b
    }
    total += varianceLeft && varianceRight ? covariance / Math.sqrt(varianceLeft * varianceRight) : 0
  }
  return total / 3
}

/** How alike two card pictures are, -1 to 1. The artwork counts twice. */
export function compareCards(left: CardFeature, right: CardFeature) {
  return 0.5 * correlation(left, right, 0, FEATURE_H) + 0.5 * correlation(left, right, ART_ROWS[0], ART_ROWS[1])
}

// ── Printing images ──────────────────────────────────────────────────────────

const features = new Map<string, Promise<CardFeature | null>>()
const MAX_DOWNLOADS = 6
let downloading = 0
const queue: Array<() => void> = []

async function slot<T>(task: () => Promise<T>): Promise<T> {
  if (downloading >= MAX_DOWNLOADS) await new Promise<void>((resolve) => queue.push(resolve))
  downloading++
  try {
    return await task()
  } finally {
    downloading--
    queue.shift()?.()
  }
}

/**
 * The grid of one printing's image (Scryfall's small image, about 12 KB), kept in
 * memory and on the device so the same printing is downloaded once.
 */
export function printingFeature(id: string, imageUrl: string): Promise<CardFeature | null> {
  let pending = features.get(id)
  if (!pending) {
    pending = (async () => {
      const stored = await readStored<Uint8Array>(`feature:${id}`)
      if (stored?.length === FEATURE_W * FEATURE_H * 3) return new Uint8ClampedArray(stored)
      const feature = await slot(async () => {
        const response = await fetch(imageUrl, { mode: 'cors' })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const bitmap = await createImageBitmap(await response.blob())
        try {
          return cardFeature(bitmap, 0, 0, bitmap.width, bitmap.height)
        } finally {
          bitmap.close()
        }
      })
      void writeStored(`feature:${id}`, new Uint8Array(feature))
      return feature
    })().catch(() => {
      features.delete(id)
      return null
    })
    features.set(id, pending)
  }
  return pending
}
