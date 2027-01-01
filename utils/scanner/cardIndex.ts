// Recognising a card by its picture, against the pictures of a set's cards kept on our
// own side (assets/img/cards, see scripts/fetchCardImages.mjs and scripts/buildCardIndex.mjs).
// No text is read and nothing is asked of Scryfall.
//
// Every card picture becomes a small grid of numbers (its "description"): the card's
// inner area shrunk to GRID_W x GRID_H cells, in three channels (brightness and two colour
// differences), each with its mean taken off and its spread evened out, so the camera's
// exposure and colour cast drop out. Two pictures are compared by the dot product of
// their descriptions: 1 for the same picture, around 0 for unrelated ones.
//
// The camera does not show the card exactly where it is expected (held in the guide by
// hand, or outlined a little off), so the card is looked for at several places and sizes
// ("poses"): first roughly, against every card of the set with a coarser grid, then the
// best few are fitted exactly (position, size and tilt) against the full grid.
//
// This file has no imports and uses only types that can be erased: Node runs it as it is
// (scripts/buildCardIndex.mjs, scripts/benchCardIndex.mjs), and the browser gets it through Vite.

/** Bump when descriptions change in any way: indexes built before are refused (see setRecognizer). */
export const INDEX_VERSION = 1

export const GRID_W = 24
export const GRID_H = 32
export const CHANNELS = 3
const CELLS = GRID_W * GRID_H
/** Numbers per card in an index. */
export const ENTRY_SIZE = CELLS * CHANNELS

const COARSE_W = GRID_W / 2
const COARSE_H = GRID_H / 2
const COARSE_SIZE = COARSE_W * COARSE_H

/** A card's width : height. */
export const CARD_ASPECT = 63 / 88

/** The part of the card the grid covers, as shares of the card: its black border says nothing. */
const AREA = { x: 0.05, y: 0.04, w: 0.9, h: 0.9 }
/** How much each channel counts: brightness, red against green, yellow against blue. */
const CHANNEL_WEIGHT = [1, 0.7, 0.7]
/** A channel's spread (per cell, in its own units) below which it is mostly noise and counts less. */
const SPREAD_FLOOR = [24, 10, 14]
/** Rows of the grid with the artwork count more than the text box, which looks alike on many cards. */
const ART_ROWS = [0.09, 0.57]
const ART_WEIGHT = 1.4
const TEXT_ROWS = [0.62, 1]
const TEXT_WEIGHT = 0.75

/** Stored descriptions: one signed byte per number, the unit-length description times this, cut off at ±127. */
const STORE_SCALE = 1500

const CELL_WEIGHT = (() => {
  const weights = new Float32Array(CELLS)
  for (let row = 0; row < GRID_H; row++) {
    const v = AREA.y + ((row + 0.5) / GRID_H) * AREA.h
    const weight = v >= ART_ROWS[0]! && v < ART_ROWS[1]! ? ART_WEIGHT : v >= TEXT_ROWS[0]! && v < TEXT_ROWS[1]! ? TEXT_WEIGHT : 1
    for (let col = 0; col < GRID_W; col++) weights[row * GRID_W + col] = weight
  }
  return weights
})()

// ── Pictures ─────────────────────────────────────────────────────────────────

/** A picture as running sums of its three channels, so the mean of any box costs four look-ups. */
export interface Raster {
  width: number
  height: number
  /** Per channel: sums over the rectangle from the top left corner, (width + 1) x (height + 1). */
  sums: Float64Array[]
}

/** Prepares a picture (RGBA pixels, row by row) for describing cards in it. */
export function rasterFrom(pixels: ArrayLike<number>, width: number, height: number): Raster {
  const stride = width + 1
  const light = new Float64Array(stride * (height + 1))
  const redGreen = new Float64Array(stride * (height + 1))
  const yellowBlue = new Float64Array(stride * (height + 1))
  for (let y = 0; y < height; y++) {
    let rowLight = 0
    let rowRedGreen = 0
    let rowYellowBlue = 0
    let offset = y * width * 4
    const row = (y + 1) * stride + 1
    const above = y * stride + 1
    for (let x = 0; x < width; x++, offset += 4) {
      const r = pixels[offset]!
      const g = pixels[offset + 1]!
      const b = pixels[offset + 2]!
      rowLight += r + g + b
      rowRedGreen += r - g
      rowYellowBlue += r + g - 2 * b
      light[row + x] = light[above + x]! + rowLight
      redGreen[row + x] = redGreen[above + x]! + rowRedGreen
      yellowBlue[row + x] = yellowBlue[above + x]! + rowYellowBlue
    }
  }
  return { width, height, sums: [light, redGreen, yellowBlue] }
}

/** Where a card lies in a picture: its center, its width in pixels and its tilt (radians, clockwise). */
export interface Pose {
  cx: number
  cy: number
  width: number
  rot: number
}

/** The pose of a card that fills the picture (a card image, or a card straightened by its outline). */
export function wholePose(raster: { width: number, height: number }): Pose {
  return { cx: raster.width / 2, cy: raster.height / 2, width: raster.width, rot: 0 }
}

/**
 * The description of the card lying at a pose in a picture: ENTRY_SIZE numbers, channel
 * after channel, of length 1. Cells off the picture take its nearest edge.
 */
export function describe(raster: Raster, pose: Pose, out: Float32Array = new Float32Array(ENTRY_SIZE)): Float32Array {
  const { width, height, sums } = raster
  const stride = width + 1
  const cardHeight = pose.width / CARD_ASPECT
  const cos = Math.cos(pose.rot)
  const sin = Math.sin(pose.rot)
  const halfW = Math.max(0.5, (AREA.w * pose.width) / GRID_W / 2)
  const halfH = Math.max(0.5, (AREA.h * cardHeight) / GRID_H / 2)
  const light = sums[0]!
  const redGreen = sums[1]!
  const yellowBlue = sums[2]!

  let cell = 0
  for (let row = 0; row < GRID_H; row++) {
    const dv = (AREA.y + ((row + 0.5) / GRID_H) * AREA.h - 0.5) * cardHeight
    for (let col = 0; col < GRID_W; col++, cell++) {
      const du = (AREA.x + ((col + 0.5) / GRID_W) * AREA.w - 0.5) * pose.width
      const x = pose.cx + du * cos - dv * sin
      const y = pose.cy + du * sin + dv * cos
      let x0 = Math.round(x - halfW)
      let x1 = Math.round(x + halfW)
      let y0 = Math.round(y - halfH)
      let y1 = Math.round(y + halfH)
      if (x0 < 0) x0 = 0
      else if (x0 > width - 1) x0 = width - 1
      if (x1 > width) x1 = width
      if (x1 <= x0) x1 = x0 + 1
      if (y0 < 0) y0 = 0
      else if (y0 > height - 1) y0 = height - 1
      if (y1 > height) y1 = height
      if (y1 <= y0) y1 = y0 + 1
      const a = y0 * stride + x0
      const b = y0 * stride + x1
      const c = y1 * stride + x0
      const d = y1 * stride + x1
      const area = (x1 - x0) * (y1 - y0)
      out[cell] = (light[d]! - light[b]! - light[c]! + light[a]!) / area
      out[CELLS + cell] = (redGreen[d]! - redGreen[b]! - redGreen[c]! + redGreen[a]!) / area
      out[2 * CELLS + cell] = (yellowBlue[d]! - yellowBlue[b]! - yellowBlue[c]! + yellowBlue[a]!) / area
    }
  }

  // Each channel: mean off, spread evened out (a flat channel stays small: it is noise), weighted.
  let total = 0
  for (let channel = 0; channel < CHANNELS; channel++) {
    const start = channel * CELLS
    let mean = 0
    for (let index = 0; index < CELLS; index++) mean += out[start + index]!
    mean /= CELLS
    let spread = 0
    for (let index = 0; index < CELLS; index++) {
      const value = out[start + index]! - mean
      out[start + index] = value
      spread += value * value
    }
    const floor = SPREAD_FLOOR[channel]!
    const scale = CHANNEL_WEIGHT[channel]! / Math.sqrt(spread / CELLS + floor * floor)
    for (let index = 0; index < CELLS; index++) {
      const value = out[start + index]! * scale * CELL_WEIGHT[index]!
      out[start + index] = value
      total += value * value
    }
  }
  const norm = total > 0 ? 1 / Math.sqrt(total) : 0
  for (let index = 0; index < ENTRY_SIZE; index++) out[index] = out[index]! * norm
  return out
}

/** A description as it is stored in an index: one signed byte per number. */
export function storeDescription(description: Float32Array, out: Int8Array, offset: number) {
  for (let index = 0; index < ENTRY_SIZE; index++) {
    const value = Math.round(description[index]! * STORE_SCALE)
    out[offset + index] = value > 127 ? 127 : value < -127 ? -127 : value
  }
}

/** The coarser grid of a description (its brightness, 2 x 2 cells each), of length 1. */
function coarsen(fine: Float32Array, fineOffset: number, out: Float32Array, outOffset: number) {
  let total = 0
  for (let row = 0; row < COARSE_H; row++) {
    for (let col = 0; col < COARSE_W; col++) {
      const at = fineOffset + row * 2 * GRID_W + col * 2
      const value = fine[at]! + fine[at + 1]! + fine[at + GRID_W]! + fine[at + GRID_W + 1]!
      out[outOffset + row * COARSE_W + col] = value
      total += value * value
    }
  }
  const norm = total > 0 ? 1 / Math.sqrt(total) : 0
  for (let index = 0; index < COARSE_SIZE; index++) out[outOffset + index] = out[outOffset + index]! * norm
}

// ── A set's cards ────────────────────────────────────────────────────────────

/** The descriptions of a set's card pictures, ready to be searched. */
export interface CardIndex {
  count: number
  fine: Float32Array
  coarse: Float32Array
}

/** An index from its stored bytes (count x ENTRY_SIZE signed bytes). */
export function createCardIndex(bytes: Int8Array): CardIndex {
  const count = Math.floor(bytes.length / ENTRY_SIZE)
  const fine = new Float32Array(count * ENTRY_SIZE)
  const coarse = new Float32Array(count * COARSE_SIZE)
  for (let entry = 0; entry < count; entry++) {
    const offset = entry * ENTRY_SIZE
    let total = 0
    for (let index = 0; index < ENTRY_SIZE; index++) total += bytes[offset + index]! * bytes[offset + index]!
    const norm = total > 0 ? 1 / Math.sqrt(total) : 0
    for (let index = 0; index < ENTRY_SIZE; index++) fine[offset + index] = bytes[offset + index]! * norm
    coarsen(fine, offset, coarse, entry * COARSE_SIZE)
  }
  return { count, fine, coarse }
}

function dot(left: Float32Array, right: Float32Array, rightOffset: number, size: number) {
  let sum = 0
  for (let index = 0; index < size; index++) sum += left[index]! * right[rightOffset + index]!
  return sum
}

// ── Looking for a card ───────────────────────────────────────────────────────

export interface Match {
  /** Which picture of the index. */
  entry: number
  /** How alike, -1 to 1. */
  score: number
  /** Where the card was found in the picture. */
  pose: Pose
}

/**
 * Where a card held in the scanner's guide may lie: the guide is a rectangle of card
 * shape in the picture; the card is mostly inside it, often smaller, rarely larger.
 */
export function guidePoses(guide: { x: number, y: number, w: number }): Pose[] {
  const poses: Pose[] = []
  const guideHeight = guide.w / CARD_ASPECT
  const cx = guide.x + guide.w / 2
  const cy = guide.y + guideHeight / 2
  for (const size of [0.78, 0.86, 0.94, 1.02]) {
    // The smaller the card, the further from the middle it may lie.
    const reach = Math.max(0, (1 - size) / 2) + 0.045
    const steps = Math.max(1, Math.round(reach / 0.045))
    for (let row = -steps; row <= steps; row++) {
      for (let col = -steps; col <= steps; col++) {
        poses.push({
          cx: cx + (col / steps) * reach * guide.w,
          cy: cy + (row / steps) * reach * guideHeight,
          width: guide.w * size,
          rot: 0,
        })
      }
    }
  }
  return poses
}

/**
 * Where a card straightened by its outline may lie in its picture: filling it, or a
 * little larger (the outline found was the card's inner frame) or smaller (a shadow widened it).
 */
export function outlinePoses(raster: { width: number, height: number }): Pose[] {
  const whole = wholePose(raster)
  return [0.94, 1, 1.07].map((size) => ({ ...whole, width: whole.width * size }))
}

/** Rough matches fitted exactly. */
const FITTED = 6
/** Matches returned. */
const RETURNED = 12
/** Fitting: steps in position and size (shares of the card's width) and tilt (radians), coarse to fine. */
const FIT_STEPS = [
  { shift: 0.03, size: 0.04, rot: 0.035 },
  { shift: 0.015, size: 0.02, rot: 0.018 },
  { shift: 0.007, size: 0.01, rot: 0.009 },
]

/**
 * The cards of the index most like the card in the picture, best first. The card is
 * looked for at each of the poses given; the best matches are then fitted exactly.
 */
export function searchCards(index: CardIndex, raster: Raster, poses: Pose[]): Match[] {
  const { count, fine, coarse } = index
  if (!count || !poses.length) return []
  const description = new Float32Array(ENTRY_SIZE)
  const rough = new Float32Array(COARSE_SIZE)

  // Roughly, at every pose, against every card.
  const roughScore = new Float32Array(count).fill(-2)
  const roughPose = new Int32Array(count)
  for (let poseIndex = 0; poseIndex < poses.length; poseIndex++) {
    describe(raster, poses[poseIndex]!, description)
    coarsen(description, 0, rough, 0)
    for (let entry = 0; entry < count; entry++) {
      const score = dot(rough, coarse, entry * COARSE_SIZE, COARSE_SIZE)
      if (score > roughScore[entry]!) {
        roughScore[entry] = score
        roughPose[entry] = poseIndex
      }
    }
  }
  const order = Array.from({ length: count }, (_, entry) => entry).sort((left, right) => roughScore[right]! - roughScore[left]!)

  // Exactly, for the best few: move, resize and tilt the card until it fits best.
  const score = (entry: number, pose: Pose) => dot(describe(raster, pose, description), fine, entry * ENTRY_SIZE, ENTRY_SIZE)
  const fitted: Match[] = []
  for (const entry of order.slice(0, FITTED)) {
    let pose = { ...poses[roughPose[entry]!]! }
    let best = score(entry, pose)
    for (const step of FIT_STEPS) {
      for (let pass = 0; pass < 2; pass++) {
        let moved = false
        const tries: Pose[] = [
          { ...pose, cx: pose.cx - step.shift * pose.width },
          { ...pose, cx: pose.cx + step.shift * pose.width },
          { ...pose, cy: pose.cy - step.shift * pose.width },
          { ...pose, cy: pose.cy + step.shift * pose.width },
          { ...pose, width: pose.width * (1 - step.size) },
          { ...pose, width: pose.width * (1 + step.size) },
          { ...pose, rot: pose.rot - step.rot },
          { ...pose, rot: pose.rot + step.rot },
        ]
        for (const candidate of tries) {
          const value = score(entry, candidate)
          if (value > best) {
            best = value
            pose = candidate
            moved = true
          }
        }
        if (!moved) break
      }
    }
    fitted.push({ entry, score: best, pose })
  }
  fitted.sort((left, right) => right.score - left.score)

  // Every card at the place the best one was found: a card the rough look ranked low still gets its score.
  const found = fitted[0]!
  describe(raster, found.pose, description)
  const matches = new Map<number, Match>(fitted.map((match) => [match.entry, match]))
  for (let entry = 0; entry < count; entry++) {
    const value = dot(description, fine, entry * ENTRY_SIZE, ENTRY_SIZE)
    const known = matches.get(entry)
    if (!known || value > known.score) matches.set(entry, { entry, score: value, pose: found.pose })
  }
  return [...matches.values()].sort((left, right) => right.score - left.score).slice(0, RETURNED)
}

// ── Is it that card? ─────────────────────────────────────────────────────────

/** A match counts as sure from this score, with this lead over the best card of another name. */
export const SURE_SCORE = 0.62
export const SURE_MARGIN = 0.2
/**
 * A match this clear needs no second look to confirm it. What tells is the lead: of 2,040
 * simulated looks at cards straightened by their outline that were not the card (wrong
 * first places and cards of another set, 6 sets), none led by more than 0.15, while about
 * 80 % of the right ones lead by 0.3 and more (scripts/benchCardIndex.mjs, "at one look").
 * Used where a second look costs the player time: in sweep mode.
 */
export const INSTANT_SCORE = 0.8
export const INSTANT_MARGIN = 0.3
/** Printings of the same card closer than this cannot be told apart by picture. */
export const SAME_PICTURE = 0.03

export interface Verdict {
  best: Match
  /** The score of the best card of another name; -1 when there is none. */
  runnerUp: number
  /** The card is this one, for sure. */
  sure: boolean
  /** So clearly this one that a single look is enough (see INSTANT_SCORE). */
  instant: boolean
  /** Other printings of the same card that look the same (see SAME_PICTURE), best first. */
  alike: Match[]
}

/**
 * What the matches say. groupOf tells which pictures show the same card by name (two
 * printings, or the two faces of a card): those do not count against each other.
 */
export function judgeMatches(matches: Match[], groupOf: (entry: number) => number): Verdict | null {
  const best = matches[0]
  if (!best) return null
  const group = groupOf(best.entry)
  let runnerUp = -1
  const alike: Match[] = []
  for (const match of matches.slice(1)) {
    if (groupOf(match.entry) !== group) {
      if (match.score > runnerUp) runnerUp = match.score
    } else if (best.score - match.score < SAME_PICTURE) {
      alike.push(match)
    }
  }
  const lead = best.score - runnerUp
  return {
    best,
    runnerUp,
    sure: best.score >= SURE_SCORE && lead >= SURE_MARGIN,
    instant: best.score >= INSTANT_SCORE && lead >= INSTANT_MARGIN,
    alike,
  }
}
