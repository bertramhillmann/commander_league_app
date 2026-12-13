import { isConfident, type NameIndex } from './cardNames'
import type { OcrBox, OcrWord } from './ocr'
import type { SweepSighting } from './sweep'

// Sweep scanning by text alone: read all text in a frame and take the lines that are
// card names as the cards. Not used at the moment: tesseract.js reads too little of
// a whole camera frame for this. Kept for the phone's own text recognition (ML Kit,
// Apple Vision) in the Android/iOS app, which is made for camera pictures.

export interface TitleDetection {
  name: string
  /** Edit cost per letter of the match (see cardNames). */
  cost: number
  /** Box of the title text, from its first word to its last. */
  box: OcrBox
  /** Typical height of the title's letters, which tells the size of the card. */
  letterHeight: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Words further apart than this many letter heights belong to different cards. */
const WORD_GAP = 1.2
/** Words a title line may have beyond the name: mana symbols read as letters. */
const EXTRA_WORDS = 2

const median = (values: number[]) => {
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

function faceWordCount(name: string) {
  return Math.min(...name.split(' // ').map((face) => face.trim().split(/\s+/).length))
}

/** The card titles among the lines of text read from a frame. */
export function findTitles(lines: OcrWord[][], names: NameIndex): TitleDetection[] {
  const found: TitleDetection[] = []
  for (const line of lines) {
    const words = line.filter((word) => /[a-z]/i.test(word.text))
    if (!words.length) continue
    const height = median(words.map((word) => word.bbox.y1 - word.bbox.y0))

    // Two cards side by side can end up in one line: split it where the words are far apart.
    const segments: OcrWord[][] = [[words[0]!]]
    for (let index = 1; index < words.length; index++) {
      const gap = words[index]!.bbox.x0 - words[index - 1]!.bbox.x1
      if (gap > WORD_GAP * height) segments.push([])
      segments.at(-1)!.push(words[index]!)
    }

    for (const segment of segments) {
      const match = names.match(segment.map((word) => word.text).join(' '))
      if (!isConfident(match)) continue
      // A title, not a sentence of rules text that starts like a card name.
      if (segment.length > faceWordCount(match.name) + EXTRA_WORDS) continue
      found.push({
        name: match.name,
        cost: match.cost,
        box: {
          x0: Math.min(...segment.map((word) => word.bbox.x0)),
          y0: Math.min(...segment.map((word) => word.bbox.y0)),
          x1: Math.max(...segment.map((word) => word.bbox.x1)),
          y1: Math.max(...segment.map((word) => word.bbox.y1)),
        },
        letterHeight: median(segment.map((word) => word.bbox.y1 - word.bbox.y0)),
      })
    }
  }
  return found
}

// Where the card lies, from its title alone (modern frames).
/** Title letters (capitals) are about this share of the card's height. */
const LETTER_SHARE = 0.029
/** The title starts this share of the card's width in from its left edge. */
const TITLE_LEFT = 0.08
/** The middle of the title line lies this share of the card's height below its top. */
const TITLE_MIDDLE = 0.072

/** The card's outline as estimated from its title (same units as the title box). */
export function cardFromTitle(title: TitleDetection, scale = 1, shiftX = 0, shiftY = 0): Rect {
  const h = (title.letterHeight / LETTER_SHARE) * scale
  const w = (h * 63) / 88
  return {
    x: title.box.x0 - TITLE_LEFT * w + shiftX * w,
    y: (title.box.y0 + title.box.y1) / 2 - TITLE_MIDDLE * h + shiftY * h,
    w,
    h,
  }
}

/** Shifted and scaled versions of the estimated outline, for the picture comparison. */
export function cardCandidates(title: TitleDetection): Rect[] {
  const rects: Rect[] = []
  for (const scale of [0.87, 1, 1.15]) {
    for (const shiftX of [-0.04, 0, 0.04]) {
      for (const shiftY of [-0.03, 0, 0.03]) rects.push(cardFromTitle(title, scale, shiftX, shiftY))
    }
  }
  return rects
}

/** A title as a sighting for the sweep tracker. */
export function titleSighting(title: TitleDetection): SweepSighting {
  return {
    name: title.name,
    cost: title.cost,
    x: (title.box.x0 + title.box.x1) / 2,
    y: (title.box.y0 + title.box.y1) / 2,
    size: cardFromTitle(title).w,
  }
}
