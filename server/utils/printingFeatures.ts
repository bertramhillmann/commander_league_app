import { decode } from 'jpeg-js'
import type { cardCatalogDatabase } from './cardCatalog'

// The tiny color grid of each printing's image, for the card scanner to tell printings
// apart by picture (see utils/scanner/imageMatch.ts, which builds the same grid from the
// camera). Computed here once per printing from Scryfall's small image and kept in the
// catalog, so a phone fetches one list instead of up to 80 images, and Scryfall's image
// servers see each image once.

type CatalogDb = Awaited<ReturnType<typeof cardCatalogDatabase>>

interface PrintingImages {
  id: string
  image_uris?: { small?: string }
  card_faces?: Array<{ image_uris?: { small?: string } }>
}

/** Grid size and trimmed edge: the same as in utils/scanner/imageMatch.ts, or the pictures would not compare. */
export const FEATURE_W = 20
export const FEATURE_H = 28
const TRIM = 0.04
export const FEATURE_BYTES = FEATURE_W * FEATURE_H * 3

/** How long one printings request may spend computing grids it does not have yet; the rest wait for the next request. */
const DEFAULT_BUDGET_MS = 6000
/** Images fetched from Scryfall at the same time. */
const CONCURRENCY = 6
/** A failed image is tried again after this long. */
const RETRY_MS = 86_400_000

const HEADERS = { 'User-Agent': 'CommanderLeague/2027 (+https://github.com/bertramhillmann/commander_league_app)', Accept: 'image/jpeg' }

const smallImage = (card: PrintingImages) => card.image_uris?.small ?? card.card_faces?.[0]?.image_uris?.small ?? null

/** A grid as base64 (small enough for a string of its bytes). */
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

/** The grid of a JPEG image: the image less a margin, shrunk to FEATURE_W x FEATURE_H by averaging. */
export function featureFromJpeg(bytes: Uint8Array): Uint8Array {
  const { width, height, data } = decode(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 4 })
  const feature = new Uint8Array(FEATURE_BYTES)
  const x0 = width * TRIM
  const y0 = height * TRIM
  const cellW = (width * (1 - 2 * TRIM)) / FEATURE_W
  const cellH = (height * (1 - 2 * TRIM)) / FEATURE_H
  for (let row = 0; row < FEATURE_H; row++) {
    const top = Math.round(y0 + row * cellH)
    const bottom = Math.min(height, Math.max(top + 1, Math.round(y0 + (row + 1) * cellH)))
    for (let col = 0; col < FEATURE_W; col++) {
      const left = Math.round(x0 + col * cellW)
      const right = Math.min(width, Math.max(left + 1, Math.round(x0 + (col + 1) * cellW)))
      let r = 0
      let g = 0
      let b = 0
      let count = 0
      for (let y = top; y < bottom; y++) {
        let offset = (y * width + left) * 4
        for (let x = left; x < right; x++, offset += 4) {
          r += data[offset]!
          g += data[offset + 1]!
          b += data[offset + 2]!
          count++
        }
      }
      const out = (row * FEATURE_W + col) * 3
      feature[out] = Math.round(r / count)
      feature[out + 1] = Math.round(g / count)
      feature[out + 2] = Math.round(b / count)
    }
  }
  return feature
}

async function fetchFeature(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`Scryfall image HTTP ${response.status}`)
  return featureFromJpeg(new Uint8Array(await response.arrayBuffer()))
}

/** Grids being computed right now, so players scanning the same card do not fetch the same image twice. */
const inFlight = new Map<string, Promise<Uint8Array | null>>()

function compute(db: CatalogDb, card: PrintingImages, url: string): Promise<Uint8Array | null> {
  let pending = inFlight.get(card.id)
  if (!pending) {
    pending = (async () => {
      const catalog = db.collection('scryfallcards')
      try {
        const feature = await fetchFeature(url)
        // A Uint8Array is stored as BSON binary.
        await catalog.updateOne({ _id: card.id as any }, { $set: { feature, featureAt: new Date() } })
        return feature
      } catch (error) {
        console.warn('[Card catalog] No picture grid for printing', card.id, (error as Error)?.message)
        await catalog.updateOne({ _id: card.id as any }, { $set: { featureAt: new Date() } }).catch(() => {})
        return null
      } finally {
        inFlight.delete(card.id)
      }
    })()
    inFlight.set(card.id, pending)
  }
  return pending
}

/**
 * The grids of these printings as base64, by printing id. Grids not computed yet are
 * computed now, a few at a time, until the time budget is used up; a printing without
 * a grid is left out, and the scanner fetches its image itself.
 */
export async function printingFeatures(db: CatalogDb, printings: PrintingImages[], budgetMs = DEFAULT_BUDGET_MS): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  if (!printings.length) return result
  const deadline = Date.now() + budgetMs
  const stored = await db.collection('scryfallcards')
    .find({ _id: { $in: printings.map((card) => card.id) as any[] } }, { projection: { feature: 1, featureAt: 1 } })
    .toArray()
  const byId = new Map(stored.map((doc) => [String(doc._id), doc as { feature?: { buffer: Uint8Array }, featureAt?: Date }]))

  const missing: Array<{ card: PrintingImages, url: string }> = []
  for (const card of printings) {
    const doc = byId.get(card.id)
    const bytes = doc?.feature?.buffer
    if (bytes && bytes.length === FEATURE_BYTES) {
      result.set(card.id, toBase64(bytes))
      continue
    }
    if (doc?.featureAt && Date.now() - new Date(doc.featureAt).getTime() < RETRY_MS) continue
    const url = smallImage(card)
    if (url) missing.push({ card, url })
  }

  // Newest printings first (the list comes sorted so), a few at a time, while there is time.
  let next = 0
  async function worker() {
    while (next < missing.length && Date.now() < deadline) {
      const { card, url } = missing[next++]!
      const feature = await compute(db, card, url)
      if (feature) result.set(card.id, toBase64(feature))
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, missing.length) }, worker))
  return result
}
