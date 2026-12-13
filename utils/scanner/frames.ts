// Camera frames for the card scanner: where the on-screen card guide lies in the
// video, cutting out the parts of the card that are read, and cheap measures of
// whether the picture is steady.

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** A card's width : height. */
export const CARD_ASPECT = 63 / 88

/** Parts of a card, as fractions of the card (left, top, width, height). Shared with the guide's look. */
export const TITLE_BAND: Rect = { x: 0.055, y: 0.035, w: 0.89, h: 0.08 }
/** Collector number, set code and language, bottom left (cards since 2014). Two lines. */
/**
 * A second look at the title for sweep scanning: only the letters' height and most of the
 * width (the mana cost cut off), with a white margin. Reads some cards the band misses.
 */
export const TITLE_TIGHT_BAND: Rect = { x: 0.055, y: 0.045, w: 0.8, h: 0.06 }
const TITLE_TIGHT_MARGIN = 16
export const COLLECTOR_BAND: Rect = { x: 0.035, y: 0.915, w: 0.5, h: 0.065 }

/** Output sizes for the OCR: text about 30 px high, which the engine reads best. */
const TITLE_HEIGHT = 72
const COLLECTOR_HEIGHT = 96

/** The guide's area in video pixels; the video fills its element like CSS object-fit: cover. */
export function cardRectInVideo(video: HTMLVideoElement, guide: HTMLElement): Rect | null {
  const width = video.videoWidth
  const height = video.videoHeight
  if (!width || !height) return null
  const view = video.getBoundingClientRect()
  const frame = guide.getBoundingClientRect()
  const scale = Math.max(view.width / width, view.height / height)
  const offsetX = (view.width - width * scale) / 2
  const offsetY = (view.height - height * scale) / 2
  return {
    x: (frame.left - view.left - offsetX) / scale,
    y: (frame.top - view.top - offsetY) / scale,
    w: frame.width / scale,
    h: frame.height / scale,
  }
}

/** A rectangle in video pixels, in CSS pixels of the video element (the reverse of cardRectInVideo). */
export function videoRectToView(video: HTMLVideoElement, rect: Rect): Rect | null {
  const width = video.videoWidth
  const height = video.videoHeight
  if (!width || !height) return null
  const view = video.getBoundingClientRect()
  const scale = Math.max(view.width / width, view.height / height)
  const offsetX = (view.width - width * scale) / 2
  const offsetY = (view.height - height * scale) / 2
  return { x: rect.x * scale + offsetX, y: rect.y * scale + offsetY, w: rect.w * scale, h: rect.h * scale }
}

export function bandRect(card: Rect, band: Rect): Rect {
  return { x: card.x + band.x * card.w, y: card.y + band.y * card.h, w: band.w * card.w, h: band.h * card.h }
}

function context(canvas: HTMLCanvasElement, width: number, height: number) {
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  return canvas.getContext('2d', { willReadFrequently: true })!
}

/** Draws part of the current video frame, scaled, onto a canvas. */
export function drawRegion(source: CanvasImageSource, region: Rect, canvas: HTMLCanvasElement, width: number, height: number) {
  const ctx = context(canvas, Math.round(width), Math.round(height))
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, region.x, region.y, region.w, region.h, 0, 0, canvas.width, canvas.height)
  return ctx
}

/**
 * Grayscale, contrast stretched, dark text on light: what the OCR reads best.
 * Title bars with light text on a dark background are inverted.
 */
function prepareForOcr(ctx: CanvasRenderingContext2D, left = 0, top = 0, width = ctx.canvas.width, height = ctx.canvas.height) {
  const image = ctx.getImageData(left, top, width, height)
  const pixels = image.data
  const gray = new Uint8ClampedArray(width * height)
  const histogram = new Uint32Array(256)
  for (let index = 0; index < gray.length; index++) {
    const offset = index * 4
    const value = (pixels[offset]! * 77 + pixels[offset + 1]! * 150 + pixels[offset + 2]! * 29) >> 8
    gray[index] = value
    histogram[value]!++
  }
  // 2nd and 98th percentile, so glare spots and deep shadows do not set the range.
  const percentile = (share: number) => {
    let seen = 0
    const target = gray.length * share
    for (let value = 0; value < 256; value++) {
      seen += histogram[value]!
      if (seen >= target) return value
    }
    return 255
  }
  const low = percentile(0.02)
  const high = Math.max(low + 1, percentile(0.98))
  let sum = 0
  for (let index = 0; index < gray.length; index++) {
    const stretched = ((gray[index]! - low) * 255) / (high - low)
    gray[index] = stretched
    sum += gray[index]!
  }
  const invert = sum / gray.length < 110
  for (let index = 0; index < gray.length; index++) {
    const value = invert ? 255 - gray[index]! : gray[index]!
    const offset = index * 4
    pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = value
    pixels[offset + 3] = 255
  }
  ctx.putImageData(image, left, top)
}

/** The card's title bar, ready for the OCR. */
export function titleImage(source: CanvasImageSource, card: Rect, canvas: HTMLCanvasElement) {
  const band = bandRect(card, TITLE_BAND)
  const ctx = drawRegion(source, band, canvas, (TITLE_HEIGHT * band.w) / band.h, TITLE_HEIGHT)
  prepareForOcr(ctx)
  return canvas
}

/** The tighter title crop (see TITLE_TIGHT_BAND), with a white margin, ready for the OCR. */
export function tightTitleImage(source: CanvasImageSource, card: Rect, canvas: HTMLCanvasElement) {
  const band = bandRect(card, TITLE_TIGHT_BAND)
  const width = Math.round((TITLE_HEIGHT * band.w) / band.h)
  const margin = TITLE_TIGHT_MARGIN
  const ctx = context(canvas, width + 2 * margin, TITLE_HEIGHT + 2 * margin)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, band.x, band.y, band.w, band.h, margin, margin, width, TITLE_HEIGHT)
  prepareForOcr(ctx, margin, margin, width, TITLE_HEIGHT)
  return canvas
}

/** The card's collector lines, ready for the OCR. */
export function collectorImage(source: CanvasImageSource, card: Rect, canvas: HTMLCanvasElement) {
  const band = bandRect(card, COLLECTOR_BAND)
  const ctx = drawRegion(source, band, canvas, (COLLECTOR_HEIGHT * band.w) / band.h, COLLECTOR_HEIGHT)
  prepareForOcr(ctx)
  return canvas
}

/** A tiny grayscale copy of the card area, to tell whether the picture moved. */
export function signature(source: CanvasImageSource, card: Rect, canvas: HTMLCanvasElement) {
  const ctx = drawRegion(source, card, canvas, 24, 34)
  const pixels = ctx.getImageData(0, 0, 24, 34).data
  const result = new Uint8Array(24 * 34)
  for (let index = 0; index < result.length; index++) {
    const offset = index * 4
    result[index] = (pixels[offset]! * 77 + pixels[offset + 1]! * 150 + pixels[offset + 2]! * 29) >> 8
  }
  return result
}

/** Mean brightness difference of two signatures, 0 (same picture) to 255. */
export function difference(left: Uint8Array, right: Uint8Array) {
  let sum = 0
  for (let index = 0; index < left.length; index++) sum += Math.abs(left[index]! - right[index]!)
  return sum / left.length
}
