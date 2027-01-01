// Made-up camera views of cards, for scripts/benchCardIndex.mjs: a card picture as a phone
// would show it in the scanner. The card is placed off-center, smaller or larger, tilted
// and seen at an angle, on a table, on other cards or held by fingers; the light is uneven,
// too dark or too bright, tinted, with a glare spot; the picture is blurred and noisy.
// Everything is drawn from a seeded random source, so a run can be repeated exactly.
//
// Two kinds of view, as the scanner's two modes cut them out (utils/scanner/setRecognizer.ts):
//   guideView    the camera's picture around the on-screen card guide ("One by one")
//   outlineView  a card straightened by the outline found for it ("Sweep")

const CARD_ASPECT = 63 / 88

/** The guide is drawn this wide, with this much of the picture around it (shares of its width). */
export const GUIDE_WIDTH = 200
export const GUIDE_MARGIN = 0.14
/** Cards are straightened to this size (see utils/scanner/cardDetector.ts). */
export const OUTLINE_WIDTH = 488
export const OUTLINE_HEIGHT = 680

/** How rough the views are: placement, light and blur all grow with it. */
export const LEVELS = { easy: 0.5, normal: 1, hard: 1.6 }

/** A random source (mulberry32): the same seed gives the same numbers. */
export function createRandom(seed) {
  let state = seed >>> 0
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
  next.between = (low, high) => low + (high - low) * next()
  next.chance = (share) => next() < share
  next.pick = (list) => list[Math.floor(next() * list.length)]
  /** Roughly bell-shaped, mean 0, spread 1. */
  next.bell = () => (next() + next() + next() + next() - 2) * 1.73
  return next
}

// ── Drawing ──────────────────────────────────────────────────────────────────

/** Half-size copies of a picture, so a card drawn small is averaged, not picked pixel by pixel. */
function smallerCopies(picture) {
  const copies = [picture]
  let current = picture
  while (current.width > 60) {
    const width = current.width >> 1
    const height = current.height >> 1
    const data = new Uint8ClampedArray(width * height * 4)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const from = (y * 2 * current.width + x * 2) * 4
        const to = (y * width + x) * 4
        for (let channel = 0; channel < 3; channel++) {
          data[to + channel] = (current.data[from + channel] + current.data[from + 4 + channel]
            + current.data[from + current.width * 4 + channel] + current.data[from + current.width * 4 + 4 + channel]) / 4
        }
      }
    }
    current = { width, height, data }
    copies.push(current)
  }
  return copies
}

const copiesOf = new WeakMap()
function copies(picture) {
  let known = copiesOf.get(picture)
  if (!known) copiesOf.set(picture, known = smallerCopies(picture))
  return known
}

/** The 3 x 3 matrix carrying four points onto four others (both as [x, y] pairs). */
function perspective(from, to) {
  const rows = []
  for (let index = 0; index < 4; index++) {
    const [x, y] = from[index]
    const [u, v] = to[index]
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u])
    rows.push([0, 0, 0, x, y, 1, -v * x, -v * y, v])
  }
  for (let column = 0; column < 8; column++) {
    let pivot = column
    for (let row = column + 1; row < 8; row++) if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row
    ;[rows[column], rows[pivot]] = [rows[pivot], rows[column]]
    for (let row = 0; row < 8; row++) {
      if (row === column) continue
      const factor = rows[row][column] / rows[column][column]
      for (let index = column; index < 9; index++) rows[row][index] -= factor * rows[column][index]
    }
  }
  return [...rows.map((row, index) => row[8] / row[index]), 1]
}

/** Draws a card picture into a float picture (3 numbers per pixel) with its corners at the quad given. */
function drawCard(target, width, height, picture, quad) {
  const cardWidth = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1])
  const levels = copies(picture)
  let level = 0
  while (level < levels.length - 1 && levels[level].width / cardWidth > 1.6) level++
  const source = levels[level]
  const matrix = perspective(quad, [[0, 0], [source.width, 0], [source.width, source.height], [0, source.height]])
  const minX = Math.max(0, Math.floor(Math.min(...quad.map((point) => point[0]))))
  const maxX = Math.min(width - 1, Math.ceil(Math.max(...quad.map((point) => point[0]))))
  const minY = Math.max(0, Math.floor(Math.min(...quad.map((point) => point[1]))))
  const maxY = Math.min(height - 1, Math.ceil(Math.max(...quad.map((point) => point[1]))))
  // Rounded corners: the card's corner radius is about 4.5 % of its width.
  const radius = source.width * 0.045
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5
      const py = y + 0.5
      const w = matrix[6] * px + matrix[7] * py + matrix[8]
      const sx = (matrix[0] * px + matrix[1] * py + matrix[2]) / w - 0.5
      const sy = (matrix[3] * px + matrix[4] * py + matrix[5]) / w - 0.5
      if (sx < -0.5 || sy < -0.5 || sx > source.width - 0.5 || sy > source.height - 0.5) continue
      const cornerX = Math.max(radius - (sx + 0.5), sx + 0.5 - (source.width - radius), 0)
      const cornerY = Math.max(radius - (sy + 0.5), sy + 0.5 - (source.height - radius), 0)
      if (cornerX * cornerX + cornerY * cornerY > radius * radius) continue
      const x0 = Math.max(0, Math.min(source.width - 1, Math.floor(sx)))
      const y0 = Math.max(0, Math.min(source.height - 1, Math.floor(sy)))
      const x1 = Math.min(source.width - 1, x0 + 1)
      const y1 = Math.min(source.height - 1, y0 + 1)
      const fx = Math.max(0, Math.min(1, sx - x0))
      const fy = Math.max(0, Math.min(1, sy - y0))
      const a = (y0 * source.width + x0) * 4
      const b = (y0 * source.width + x1) * 4
      const c = (y1 * source.width + x0) * 4
      const d = (y1 * source.width + x1) * 4
      const to = (y * width + x) * 3
      for (let channel = 0; channel < 3; channel++) {
        const top = source.data[a + channel] * (1 - fx) + source.data[b + channel] * fx
        const bottom = source.data[c + channel] * (1 - fx) + source.data[d + channel] * fx
        target[to + channel] = top * (1 - fy) + bottom * fy
      }
    }
  }
}

/** The corners of a card: center, width, tilt (radians), and each corner pushed a little (seen at an angle). */
function cardQuad(random, cx, cy, cardWidth, tilt, skew) {
  const cardHeight = cardWidth / CARD_ASPECT
  const cos = Math.cos(tilt)
  const sin = Math.sin(tilt)
  return [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([u, v]) => {
    const x = u * cardWidth + random.between(-skew, skew) * cardWidth
    const y = v * cardHeight + random.between(-skew, skew) * cardWidth
    return [cx + x * cos - y * sin, cy + x * sin + y * cos]
  })
}

const SURFACES = [
  [92, 64, 44], [128, 96, 64], [60, 44, 34], // wood
  [226, 222, 214], [196, 196, 200], // light table, paper
  [26, 26, 30], [40, 62, 48], [44, 52, 92], [120, 30, 34], // dark table, playmats
]

/** A table to lay the card on: one colour, a little uneven, sometimes with a grain. */
function drawSurface(random, target, width, height) {
  const base = random.pick(SURFACES).map((value) => value * random.between(0.8, 1.2))
  const slopeX = random.between(-0.25, 0.25)
  const slopeY = random.between(-0.25, 0.25)
  const grain = random.chance(0.4) ? random.between(4, 14) : 0
  const grainWidth = random.between(3, 11)
  const grainTilt = random.between(-0.3, 0.3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const light = 1 + slopeX * (x / width - 0.5) + slopeY * (y / height - 0.5)
      const lines = grain ? grain * Math.sin((y + x * grainTilt) / grainWidth + 3 * Math.sin(x / 37)) : 0
      const to = (y * width + x) * 3
      for (let channel = 0; channel < 3; channel++) target[to + channel] = base[channel] * light + lines
    }
  }
}

/** A finger over the card's edge: a skin-coloured oval reaching in from the side or from below. */
function drawFinger(random, target, width, height, cx, cy, cardWidth) {
  const cardHeight = cardWidth / CARD_ASPECT
  const fromBelow = random.chance(0.5)
  const reach = random.between(0.06, 0.16) * cardWidth
  const thick = random.between(0.13, 0.2) * cardWidth
  const long = cardWidth * 0.9
  const side = random.chance(0.5) ? -1 : 1
  const center = fromBelow
    ? [cx + random.between(-0.35, 0.35) * cardWidth, cy + cardHeight / 2 - reach + long / 2]
    : [cx + side * (cardWidth / 2 - reach + long / 2), cy + random.between(-0.1, 0.4) * cardHeight]
  const radii = fromBelow ? [thick / 2, long / 2] : [long / 2, thick / 2]
  const skin = random.pick([[224, 172, 140], [198, 140, 108], [240, 196, 170], [150, 100, 76]]).map((value) => value * random.between(0.85, 1.1))
  for (let y = Math.max(0, Math.floor(center[1] - radii[1])); y < Math.min(height, center[1] + radii[1]); y++) {
    for (let x = Math.max(0, Math.floor(center[0] - radii[0])); x < Math.min(width, center[0] + radii[0]); x++) {
      const distance = ((x - center[0]) / radii[0]) ** 2 + ((y - center[1]) / radii[1]) ** 2
      if (distance > 1) continue
      const shade = 1 - 0.25 * distance
      const to = (y * width + x) * 3
      for (let channel = 0; channel < 3; channel++) target[to + channel] = skin[channel] * shade
    }
  }
}

/** Blurs a float picture with a box of the given half-width, sideways or up and down (running sums). */
function boxBlur(target, width, height, half, vertical) {
  if (half < 1) return
  const length = vertical ? height : width
  const lines = vertical ? width : height
  const line = new Float32Array(length)
  for (let channel = 0; channel < 3; channel++) {
    for (let index = 0; index < lines; index++) {
      const at = (position) => (vertical ? (position * width + index) : (index * width + position)) * 3 + channel
      for (let position = 0; position < length; position++) line[position] = target[at(position)]
      let sum = 0
      let count = 0
      for (let position = 0; position <= Math.min(half, length - 1); position++) {
        sum += line[position]
        count++
      }
      for (let position = 0; position < length; position++) {
        target[at(position)] = sum / count
        const enter = position + half + 1
        const leave = position - half
        if (enter < length) {
          sum += line[enter]
          count++
        }
        if (leave >= 0) {
          sum -= line[leave]
          count--
        }
      }
    }
  }
}

/**
 * What the camera and the room's light do to the picture; then the float picture becomes
 * RGBA bytes. truth, when given, is told what was done (for the benchmark's notes on a view).
 */
function photograph(random, target, width, height, rough, cardWidth, truth = {}) {
  // Out of focus (three box blurs are close to a round blur), and the hand moving.
  const focus = Math.max(0, random.between(-0.3, 1) * rough) * (cardWidth / 200) * 1.6
  for (let pass = 0; pass < 3; pass++) {
    boxBlur(target, width, height, Math.round(focus * (pass === 2 ? 0.5 : 1) / 1.5), false)
    boxBlur(target, width, height, Math.round(focus * (pass === 2 ? 0.5 : 1) / 1.5), true)
  }
  if (random.chance(0.25 * rough)) boxBlur(target, width, height, Math.round(random.between(1, 4) * rough * (cardWidth / 200)), random.chance(0.5))

  const gain = random.between(1 - 0.3 * rough, 1 + 0.22 * rough)
  const gamma = random.between(1 - 0.2 * rough, 1 + 0.28 * rough)
  const tint = [0, 1, 2].map(() => 1 + random.between(-0.1, 0.1) * rough)
  const colour = random.between(1 - 0.3 * rough, 1 + 0.12 * rough)
  const haze = Math.max(0, random.between(-0.05, 0.16) * rough)
  const shadow = Math.max(0, random.between(-0.1, 0.3) * rough)
  const shadowTurn = random.between(0, Math.PI * 2)
  const noise = random.between(1, 4.5) * rough

  // A glare spot: the room's lamp mirrored on the card or its sleeve.
  const glare = random.chance(0.3 * rough)
    ? {
        x: width * random.between(0.2, 0.8),
        y: height * random.between(0.15, 0.85),
        rx: cardWidth * random.between(0.1, 0.28),
        ry: cardWidth * random.between(0.08, 0.2),
        strength: random.between(0.35, 0.95),
      }
    : null

  truth.glare = Boolean(glare)
  truth.blur = focus
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 3
      const to = (y * width + x) * 4
      const along = ((x / width - 0.5) * Math.cos(shadowTurn) + (y / height - 0.5) * Math.sin(shadowTurn)) + 0.5
      const light = gain * (1 - shadow * along)
      const mean = (target[from] + target[from + 1] + target[from + 2]) / 3
      const shine = glare ? glare.strength * Math.exp(-(((x - glare.x) / glare.rx) ** 2 + ((y - glare.y) / glare.ry) ** 2)) : 0
      for (let channel = 0; channel < 3; channel++) {
        let value = mean + (target[from + channel] - mean) * colour
        value = 255 * Math.pow(Math.max(0, value) / 255, gamma) * light * tint[channel]
        value = value * (1 - haze) + 190 * haze
        value = value + (255 - value) * shine
        data[to + channel] = value + random.bell() * noise
      }
      data[to + 3] = 255
    }
  }
  return data
}

// ── Views ────────────────────────────────────────────────────────────────────

/**
 * The camera's picture around the scanner's guide, with a card held in it (picture), or
 * with nothing in it (picture null). others: card pictures that may lie underneath.
 * Returns the picture, where the guide is in it, and what was drawn (truth).
 */
export function guideView(random, picture, { level = 'normal', others = [] } = {}) {
  const rough = LEVELS[level]
  const margin = Math.round(GUIDE_WIDTH * GUIDE_MARGIN)
  const guideHeight = Math.round(GUIDE_WIDTH / CARD_ASPECT)
  const width = GUIDE_WIDTH + 2 * margin
  const height = guideHeight + 2 * margin
  const target = new Float32Array(width * height * 3)
  drawSurface(random, target, width, height)

  const guideCx = width / 2
  const guideCy = height / 2
  // What was drawn, for the benchmark to tell which views go wrong: not known to the scanner.
  const truth = { below: false, fingers: 0 }
  // Cards opened before often lie underneath, shifted and turned.
  if (others.length && random.chance(0.45)) {
    truth.below = true
    const below = random.pick(others)
    const size = GUIDE_WIDTH * random.between(0.8, 1.05)
    drawCard(target, width, height, below, cardQuad(random,
      guideCx + random.between(-0.3, 0.3) * GUIDE_WIDTH, guideCy + random.between(-0.3, 0.3) * GUIDE_WIDTH, size, random.between(-0.25, 0.25), 0.01))
  }

  let cardWidth = GUIDE_WIDTH
  if (picture) {
    const size = random.between(Math.max(0.68, 0.84 - 0.08 * rough), 1 + 0.03 * rough)
    cardWidth = GUIDE_WIDTH * size
    const reach = (Math.max(0, 1 - size) / 2 + 0.02 * rough) * GUIDE_WIDTH
    const cx = guideCx + random.between(-reach, reach)
    const cy = guideCy + random.between(-reach, reach) / CARD_ASPECT
    const tilt = random.between(-0.07, 0.07) * rough
    drawCard(target, width, height, picture, cardQuad(random, cx, cy, cardWidth, tilt, 0.02 * rough))
    if (random.chance(0.3 * rough)) {
      drawFinger(random, target, width, height, cx, cy, cardWidth)
      truth.fingers++
    }
    if (random.chance(0.12 * rough)) {
      drawFinger(random, target, width, height, cx, cy, cardWidth)
      truth.fingers++
    }
    truth.pose = { cx, cy, width: cardWidth, rot: tilt }
  }

  return {
    width,
    height,
    data: photograph(random, target, width, height, rough, cardWidth, truth),
    guide: { x: margin, y: margin, w: GUIDE_WIDTH },
    truth,
  }
}

/** A card as the sweep mode straightens it: filling the picture, as exactly as its outline was found. */
export function outlineView(random, picture, { level = 'normal' } = {}) {
  const rough = LEVELS[level]
  const width = OUTLINE_WIDTH
  const height = OUTLINE_HEIGHT
  const target = new Float32Array(width * height * 3)
  drawSurface(random, target, width, height)
  // Mostly the card's edge; sometimes its inner frame (the card is then larger than the picture) or a shadow beside it (smaller).
  const kind = random()
  const size = kind < 0.65 ? random.between(0.99, 1.01) : kind < 0.85 ? random.between(1.03, 1.07) : random.between(0.94, 0.98)
  const quad = cardQuad(random, width / 2 + random.between(-0.01, 0.01) * rough * width, height / 2 + random.between(-0.01, 0.01) * rough * width,
    width * size, random.between(-0.012, 0.012) * rough, 0.012 * rough)
  drawCard(target, width, height, picture, quad)
  return { width, height, data: photograph(random, target, width, height, rough, width) }
}
