import { isConfident, matchKey, matchTitle, type NameIndex, type SetIndex } from './cardNames'
import type { OcrBox, OcrWord } from './ocr'

// Sweep scanning by text alone: read all text in a frame and take the lines that are
// card names as the cards. Used in the app, where the phone's own text recognition
// (ML Kit) reads whole camera pictures well; tesseract.js reads too little of them.
// The sweep loop matches these titles to the outlines the card detection found, and
// follows the titles without one (cards overlapping, or on a busy table) by themselves.

export interface TitleDetection {
  name: string
  /** Edit cost per letter of the match (see cardNames). */
  cost: number
  /** How much worse the next best name fits. */
  margin: number
  /** The name is a card of the set the player is scanning. */
  inSet: boolean
  /** Box of the title text, from its first word to its last. */
  box: OcrBox
  /** Typical height of the title's letters, which tells the size of the card. */
  letterHeight: number
  /** Nothing is written right above or below it, as with a title; card names in rules and flavor text have neighbors. */
  alone: boolean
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

/**
 * Card names that also stand alone on a line of other cards: abilities in the rules
 * text, card types, and the copyright line ("Wizards of the Coast"). Without the card's outline they are not taken for a title.
 */
const RULES_WORDS = new Set([
  'absorb', 'afflict', 'afterlife', 'bargain', 'battlecry', 'blight', 'conspiracy', 'delirium', 'dredge', 'endure',
  'enrage', 'exile', 'explore', 'fabricate', 'fear', 'fight', 'flash', 'flashback', 'fortify', 'gravestorm',
  'harmonize', 'heal', 'investigate', 'levelup', 'lifelink', 'manifest', 'manifestdread', 'melee', 'mobilize',
  'morph', 'overload', 'persist', 'provoke', 'rally', 'rebound', 'recover', 'regenerate', 'replicate', 'sacrifice',
  'suspend', 'undergrowth', 'unearth', 'vanishing', 'vigilance', 'void', 'wizardsofthe',
])
/** What follows this on a line is a creature type or the like ("Creature — Minotaur Warrior"), not a title. */
const CARD_TYPE = /^(artifact|battle|creature|enchantment|instant|kindred|land|planeswalker|sorcery|tribal)\W*$/i
/** Highest edit cost per letter to take a text without a card's outline around it for a title. */
const LOOSE_COST = 0.1
/** Lines of one text are closer than this many letter heights (middle to middle); the titles of piled cards are further apart. */
const LINE_GAP = 2.2
/** Rules text is smaller than the title of the same card: below this share of its letter height. */
const SMALL_PRINT = 0.85

const median = (values: number[]) => {
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

function letterHeightOf(word: OcrWord) {
  return word.letterHeight ?? word.bbox.y1 - word.bbox.y0
}

function boxOf(words: OcrWord[]): OcrBox {
  return {
    x0: Math.min(...words.map((word) => word.bbox.x0)),
    y0: Math.min(...words.map((word) => word.bbox.y0)),
    x1: Math.max(...words.map((word) => word.bbox.x1)),
    y1: Math.max(...words.map((word) => word.bbox.y1)),
  }
}

/** Whether no line of text lies right above or below the box (text beside it, like a mana cost, does not matter). */
function standsAlone(box: OcrBox, letterHeight: number, lines: OcrBox[]) {
  const middle = (box.y0 + box.y1) / 2
  return !lines.some((line) => {
    const distance = Math.abs((line.y0 + line.y1) / 2 - middle)
    return distance > 0.7 * letterHeight && distance < LINE_GAP * letterHeight && line.x0 < box.x1 && line.x1 > box.x0
  })
}

function faceWordCount(name: string) {
  return Math.min(...name.split(' // ').map((face) => face.trim().split(/\s+/).length))
}

/** The card titles among the lines of text read from a frame. */
export function findTitles(lines: OcrWord[][], names: NameIndex, set: SetIndex | null = null): TitleDetection[] {
  const found: TitleDetection[] = []
  const lineBoxes = lines.filter((line) => line.some((word) => /[a-z]{2}/i.test(word.text))).map(boxOf)
  for (const line of lines) {
    const words = line.filter((word) => /[a-z]/i.test(word.text))
    if (!words.length) continue
    const height = median(words.map(letterHeightOf))

    // Two cards side by side can end up in one line: split it where the words are far apart.
    const segments: OcrWord[][] = [[words[0]!]]
    for (let index = 1; index < words.length; index++) {
      const gap = words[index]!.bbox.x0 - words[index - 1]!.bbox.x1
      if (gap > WORD_GAP * height) segments.push([])
      segments.at(-1)!.push(words[index]!)
    }

    for (const [index, segment] of segments.entries()) {
      if (CARD_TYPE.test(segments[index - 1]?.at(-1)?.text ?? '')) continue
      const match = matchTitle(segment.map((word) => word.text).join(' '), names, set)
      if (!isConfident(match)) continue
      // A title, not a sentence of rules text that starts like a card name.
      if (segment.length > faceWordCount(match.name) + EXTRA_WORDS) continue
      const box = boxOf(segment)
      const letterHeight = median(segment.map(letterHeightOf))
      found.push({
        name: match.name,
        cost: match.cost,
        margin: match.runnerUpCost - match.cost,
        inSet: match.inSet,
        box,
        letterHeight,
        alone: standsAlone(box, letterHeight, lineBoxes),
      })
    }
  }
  return found
}

// Where the card lies, from its title alone (modern frames, as ML Kit boxes it).
/** Title letters (capitals) are about this share of the card's height. */
const LETTER_SHARE = 0.029
/** The title starts this share of the card's width in from its left edge. */
const TITLE_LEFT = 0.087
/** The middle of the title line lies this share of the card's height below its top. */
const TITLE_MIDDLE = 0.077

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

/** The middle of a title's box. */
export function titleCenter(title: TitleDetection) {
  return { x: (title.box.x0 + title.box.x1) / 2, y: (title.box.y0 + title.box.y1) / 2 }
}

/**
 * Of the titles outside every outline found, those that are cards of their own: read
 * clearly, not part of a card's rules or flavor text, and the whole card in the frame (one still coming into view is
 * better read once its outline shows).
 */
export function looseTitles(titles: TitleDetection[], frameWidth: number, frameHeight: number): TitleDetection[] {
  const slack = 0.03
  return titles.filter((title) => {
    if (!title.alone || title.cost > LOOSE_COST || RULES_WORDS.has(matchKey(title.name))) return false
    const card = cardFromTitle(title)
    if (card.x < -slack * card.w || card.y < -slack * card.h) return false
    if (card.x + card.w > frameWidth + slack * card.w || card.y + card.h > frameHeight + slack * card.h) return false
    const { x, y } = titleCenter(title)
    return !titles.some((other) => {
      if (other === title || title.letterHeight >= SMALL_PRINT * other.letterHeight) return false
      const body = cardFromTitle(other)
      return x > body.x && x < body.x + body.w && y > body.y && y < body.y + body.h
    })
  })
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

