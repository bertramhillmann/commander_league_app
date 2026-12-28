// Following cards from frame to frame while the camera sweeps over them. Cards are
// placed by the camera's movement (all cards move together), so a card seen in
// several frames counts once while two copies lying side by side count twice.
//
// Every card found in a frame is followed, whether its title was read or not: the
// positions alone tell how far the picture moved, and a card lying where a counted
// one lies is that card and need not be read again. A frame goes in two steps:
// beginFrame places the cards found by position, sight adds the names read on
// some of them, endFrame forgets what is stale. Positions alone can mislead when
// cards lie at even spacing and the picture moved by one spacing: the loop checks
// each placement against the card's picture and calls distrust when one is wrong.

import type { CardFeature } from './imageMatch'

/** A card found in a frame, by position only. */
export interface SweepQuad {
  /** Where the card is in the frame (any fixed point of it, e.g. its center), in frame pixels. */
  x: number
  y: number
  /** The card's width in frame pixels. */
  size: number
}

/** One card read in one frame. */
export interface SweepSighting extends SweepQuad {
  name: string
  /** Edit cost per letter of the name match (see cardNames). */
  cost: number
  /** How much worse the next best name fits (its cost minus this one's). */
  margin?: number
  /** The name is a card of the set the player is scanning (see cardNames.matchTitle). */
  inSet?: boolean
  /** Only the title was found, not the card's outline (see textSweep): counted more carefully. */
  loose?: boolean
}

export interface SweepTrack {
  id: number
  /** null while the card was found but its title not read yet. */
  name: string | null
  /** Position on the table: where the card is, minus how far the picture has moved since the start. */
  worldX: number
  worldY: number
  /** Where the card was in the last frame it was seen (frame pixels). */
  screenX: number
  screenY: number
  /** Cards are compared by table position only within one unbroken stretch of following. */
  stretch: number
  lastFrame: number
  lastSeen: number
  /** Frames in which the title was read as this name. */
  sightings: number
  bestCost: number
  counted: boolean
  /** When the card was first read as its current name; 0 while unnamed. */
  namedAt: number
  /** A tiny picture of the card, to check that a card placed on this track by position is this card. */
  picture?: CardFeature
  /** How the card looked when it was last read, in case the player adds it by hand (see count). */
  preview?: { thumbnail: string, feature: CardFeature }
}

/** A card seen again after following was lost is the same card if seen this recently. */
const REVISIT_MS = 10_000
/** Two sightings closer than this share of a card's width are the same card. */
const SAME_PLACE = 0.8
/** A long name read perfectly counts at once; others need a second sighting... */
const INSTANT_LETTERS = 6
/** ...or a near-perfect read of a longer name that no other name comes close to... */
const INSTANT_NEAR = { letters: 8, cost: 0.1, margin: 0.15 }
/** ...or a good read of a card of the set the player is scanning. */
const INSTANT_IN_SET_COST = 0.15
/** A card known by its title alone counts once read for this long: its outline may still show, for a better picture. */
const LOOSE_AFTER_MS = 1000
/** With one card on a side, its move is believed only if the camera did not jump further than this many card widths. */
const MAX_SINGLE_MOVE = 2

function letters(name: string) {
  return name.replace(/[^a-z]/gi, '').length
}

export function createSweepTracker() {
  let tracks: SweepTrack[] = []
  /** The track of each card of the current frame, by the card's index. */
  let placed: SweepTrack[] = []
  /** The cards of the current frame and how the tracks they were placed on looked before, in case the placing was wrong. */
  let currentQuads: SweepQuad[] = []
  let before = new Map<SweepTrack, Pick<SweepTrack, 'worldX' | 'worldY' | 'screenX' | 'screenY' | 'lastFrame' | 'lastSeen'>>()
  let nextId = 1
  let frame = 0
  let stretch = 0
  let shiftX = 0
  let shiftY = 0

  /**
   * How far the picture moved since the last frame: the offset that carries most cards
   * of the last frame onto cards of this one (all cards move together). null when the
   * frames cannot be matched.
   */
  function estimateMove(quads: SweepQuad[], previous: SweepTrack[]) {
    if (!quads.length || !previous.length) return null
    let best: { x: number, y: number, support: number, length: number } | null = null
    for (const quad of quads) {
      for (const track of previous) {
        const x = quad.x - track.screenX
        const y = quad.y - track.screenY
        let support = 0
        for (const other of quads) {
          const carried = previous.some((candidate) =>
            Math.hypot(other.x - candidate.screenX - x, other.y - candidate.screenY - y) < (SAME_PLACE / 2) * other.size)
          if (carried) support++
        }
        const length = Math.hypot(x, y)
        // The camera moves slowly: of equally supported offsets the shortest is the likely one.
        if (!best || support > best.support || (support === best.support && length < best.length)) best = { x, y, support, length }
      }
    }
    if (!best) return null
    if (best.support >= 2) return best
    // One card on a side: the same card, unless the picture jumped a long way.
    const single = quads.length === 1 || previous.length === 1
    const size = Math.max(...quads.map((quad) => quad.size))
    return single && best.length < MAX_SINGLE_MOVE * size ? best : null
  }

  /**
   * Places the cards found in a frame: each gets the track it lies on, or a new,
   * unnamed one. Returns the tracks in the order of the quads.
   */
  function beginFrame(quads: SweepQuad[], now: number): SweepTrack[] {
    frame++
    const previous = tracks.filter((track) => track.lastFrame === frame - 1)
    const move = estimateMove(quads, previous)
    if (move) {
      shiftX += move.x
      shiftY += move.y
    } else if (tracks.length) {
      // Nothing carries over from the last frame: positions from before cannot be compared any more.
      stretch++
    }

    currentQuads = quads
    before = new Map()
    place(quads, now, true)
    return placed
  }

  function place(quads: SweepQuad[], now: number, reuse: boolean) {
    placed = []
    const taken = new Set<SweepTrack>()
    // Bigger cards are closer and placed more surely, so they choose first.
    const order = quads.map((_, index) => index).sort((left, right) => quads[right]!.size - quads[left]!.size)
    for (const index of order) {
      const quad = quads[index]!
      const worldX = quad.x - shiftX
      const worldY = quad.y - shiftY
      let track = reuse
        ? tracks
          .filter((candidate) => candidate.stretch === stretch && !taken.has(candidate))
          .map((candidate) => ({ candidate, distance: Math.hypot(candidate.worldX - worldX, candidate.worldY - worldY) }))
          .filter(({ distance }) => distance < SAME_PLACE * quad.size)
          .sort((left, right) => left.distance - right.distance)[0]?.candidate
        : undefined
      if (track) {
        const { screenX, screenY, lastFrame, lastSeen } = track
        before.set(track, { worldX: track.worldX, worldY: track.worldY, screenX, screenY, lastFrame, lastSeen })
        Object.assign(track, { worldX, worldY, screenX: quad.x, screenY: quad.y, lastFrame: frame, lastSeen: now })
      } else {
        track = {
          id: nextId++,
          name: null,
          worldX,
          worldY,
          screenX: quad.x,
          screenY: quad.y,
          stretch,
          lastFrame: frame,
          lastSeen: now,
          sightings: 0,
          bestCost: Infinity,
          counted: false,
          namedAt: 0,
        }
        tracks.push(track)
      }
      taken.add(track)
      placed[index] = track
    }
  }

  /**
   * A card placed on a track by position turned out to be another card (by its
   * picture): the picture's movement was misjudged, so no placement of this frame is
   * trusted. The tracks go back to how they were, and every card of the frame starts
   * a new, unnamed track in a new stretch; the names read then find the old tracks
   * again (see sight). Returns the new tracks in the order of the cards.
   */
  function distrust(now: number): SweepTrack[] {
    for (const [track, state] of before) Object.assign(track, state)
    before = new Map()
    tracks = tracks.filter((track) => track.lastFrame !== frame)
    stretch++
    place(currentQuads, now, false)
    return placed
  }

  /**
   * The title of the card at this index (of the quads given to beginFrame) was read.
   * Returns the card's track, which may be an older one it turned out to be, and
   * whether the card is counted for the first time now.
   */
  function sight(index: number, sighting: SweepSighting, now: number): { track: SweepTrack, counted: boolean } {
    let track = placed[index]
    if (!track) throw new Error(`No card ${index} in this frame`)
    const { name, cost } = sighting

    if (track.name === null) {
      // Following was lost in between: a card with this name seen moments ago is most likely this one.
      const earlier = tracks.find((candidate) =>
        candidate !== track && candidate.name === name && candidate.stretch !== stretch
        && now - candidate.lastSeen < REVISIT_MS && !placed.includes(candidate))
      if (earlier) {
        Object.assign(earlier, {
          worldX: track.worldX,
          worldY: track.worldY,
          screenX: track.screenX,
          screenY: track.screenY,
          stretch,
          lastFrame: frame,
          lastSeen: now,
        })
        tracks = tracks.filter((candidate) => candidate !== track)
        placed[index] = earlier
        track = earlier
      } else {
        track.name = name
        track.namedAt = now
      }
      track.sightings++
      track.bestCost = Math.min(track.bestCost, cost)
    } else if (track.name === name) {
      track.sightings++
      track.bestCost = Math.min(track.bestCost, cost)
    } else if (!track.counted && cost < track.bestCost) {
      // Read differently than before and more clearly: the better reading starts over.
      track.name = name
      track.namedAt = now
      track.sightings = 1
      track.bestCost = cost
    } else {
      // A counted card read differently now: the readings that counted it outweigh one odd one.
      return { track, counted: false }
    }

    const count = letters(name)
    const instant = (cost === 0 && count >= INSTANT_LETTERS)
      || (cost <= INSTANT_NEAR.cost && count >= INSTANT_NEAR.letters && (sighting.margin ?? 0) >= INSTANT_NEAR.margin)
      || (sighting.inSet === true && cost <= INSTANT_IN_SET_COST)
    const sure = sighting.loose
      ? track.sightings >= 2 && now - track.namedAt >= LOOSE_AFTER_MS
      : track.sightings >= 2 || instant
    if (!track.counted && sure) {
      track.counted = true
      return { track, counted: true }
    }
    return { track, counted: false }
  }

  /** Forgets cards that can no longer be met again. */
  function endFrame(now: number) {
    tracks = tracks
      .filter((track) => track.name
        // Named cards stay while they can be revisited; unnamed ones only matter for the next frame's movement.
        ? track.stretch === stretch || now - track.lastSeen < REVISIT_MS
        : track.lastFrame === frame)
      .slice(-400)
  }

  /** Cards read but not counted yet, seen this recently: the player may add one by hand. */
  function unlocked(now: number) {
    return tracks.filter((track) => track.name !== null && !track.counted && now - track.lastSeen < REVISIT_MS)
  }

  /** Counts a card on the player's word. Returns its track, or null when it is gone or counted already. */
  function count(id: number) {
    const track = tracks.find((candidate) => candidate.id === id)
    if (!track || track.name === null || track.counted) return null
    track.counted = true
    return track
  }

  return {
    beginFrame,
    distrust,
    sight,
    endFrame,
    unlocked,
    count,
    reset() {
      tracks = []
      placed = []
      currentQuads = []
      before = new Map()
      frame = 0
      stretch = 0
      shiftX = 0
      shiftY = 0
    },
  }
}

export type SweepTracker = ReturnType<typeof createSweepTracker>
