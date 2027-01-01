import { createCardIndex, guidePoses, judgeMatches, outlinePoses, rasterFrom, searchCards } from './cardIndex'

// One look at a camera picture for a card of the set being scanned (see cardIndex.ts for
// how pictures are compared). Kept apart from the browser's side (setRecognizer.ts) because
// it runs in a worker (workers/cardPictures.worker.ts), so the camera view stays smooth
// while a phone compares a few hundred pictures; and on the page itself where workers
// do not start.

export interface PictureRequest {
  /**
   * guide: the camera's picture around the scanner's guide, the card held somewhere in it.
   * outline: a card straightened by the outline found for it, filling the picture.
   */
  kind: 'guide' | 'outline'
  width: number
  height: number
  /** RGBA pixels, row by row. */
  pixels: Uint8ClampedArray
  /** Where the guide is in the picture (its left, top and width; it has a card's shape). */
  guide?: { x: number, y: number, w: number }
}

export interface PictureReply {
  /** The pictures of the index most like the card, best first. */
  matches: Array<{ entry: number, score: number }>
  /** The score of the best card of another name. */
  runnerUp: number
  sure: boolean
  /** So clearly the best card that one look is enough. */
  instant: boolean
  /** Other printings of the best card that look the same. */
  alike: number[]
  /** How long the look took. */
  ms: number
}

export interface PictureEngine {
  look: (request: PictureRequest) => PictureReply | null
}

/**
 * An engine for one set: bytes are its index (public/scanner/sets/<set>.bin), groups
 * tell for each picture which card it shows by name (pictures of one name share a number).
 */
export function createPictureEngine(bytes: Int8Array, groups: Int32Array): PictureEngine {
  const index = createCardIndex(bytes)
  const groupOf = (entry: number) => groups[entry] ?? -1
  return {
    look(request) {
      const started = performance.now()
      const raster = rasterFrom(request.pixels, request.width, request.height)
      const poses = request.kind === 'guide' && request.guide ? guidePoses(request.guide) : outlinePoses(raster)
      const found = searchCards(index, raster, poses)
      const verdict = judgeMatches(found, groupOf)
      if (!verdict) return null
      return {
        matches: found.map(({ entry, score }) => ({ entry, score })),
        runnerUp: verdict.runnerUp,
        sure: verdict.sure,
        instant: verdict.instant,
        alike: verdict.alike.map((match) => match.entry),
        ms: performance.now() - started,
      }
    },
  }
}
