// Following cards from frame to frame while the camera sweeps over them. Cards are
// placed by the camera's movement (all cards move together), so a card seen in
// several frames counts once while two copies lying side by side count twice.

/** One card read in one frame. */
export interface SweepSighting {
  name: string
  /** Edit cost per letter of the name match (see cardNames). */
  cost: number
  /** Where the card is in the frame (any fixed point of it, e.g. its center), in frame pixels. */
  x: number
  y: number
  /** The card's width in frame pixels. */
  size: number
}

export interface SweepTrack {
  id: number
  name: string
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
  sightings: number
  bestCost: number
  counted: boolean
}

/** A card seen again after following was lost is the same card if seen this recently. */
const REVISIT_MS = 10_000
/** Two sightings closer than this share of a card's width are the same card. */
const SAME_PLACE = 0.8
/** A long name read perfectly counts at once; others need a second sighting. */
const INSTANT_LETTERS = 6

const median = (values: number[]) => {
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

export function createSweepTracker() {
  let tracks: SweepTrack[] = []
  let nextId = 1
  let frame = 0
  let stretch = 0
  let shiftX = 0
  let shiftY = 0

  /**
   * Takes the cards read in one frame. Returns the cards counted for the first time
   * in it, and the track of each sighting (same order).
   */
  function update(sightings: SweepSighting[], now: number) {
    frame++

    // How far the picture moved: cards seen in the last frame and now, unique by name on both sides.
    const previous = tracks.filter((track) => track.lastFrame === frame - 1)
    const moves: Array<{ x: number, y: number }> = []
    for (const sighting of sightings) {
      const sameNow = sightings.filter((other) => other.name === sighting.name)
      const sameBefore = previous.filter((track) => track.name === sighting.name)
      if (sameNow.length !== 1 || sameBefore.length !== 1) continue
      moves.push({ x: sighting.x - sameBefore[0]!.screenX, y: sighting.y - sameBefore[0]!.screenY })
    }
    if (moves.length) {
      shiftX += median(moves.map((move) => move.x))
      shiftY += median(moves.map((move) => move.y))
    } else if (tracks.length) {
      // Nothing seen in both frames: positions from before cannot be compared any more.
      stretch++
    }

    const assigned = new Map<SweepSighting, SweepTrack>()
    const counted: SweepTrack[] = []
    for (const sighting of [...sightings].sort((left, right) => left.cost - right.cost)) {
      const worldX = sighting.x - shiftX
      const worldY = sighting.y - shiftY
      const taken = new Set(assigned.values())
      const candidates = tracks.filter((track) => track.name === sighting.name && !taken.has(track))

      let track: SweepTrack | undefined = candidates
        .filter((candidate) => candidate.stretch === stretch)
        .map((candidate) => ({ candidate, distance: Math.hypot(candidate.worldX - worldX, candidate.worldY - worldY) }))
        .filter(({ distance }) => distance < SAME_PLACE * sighting.size)
        .sort((left, right) => left.distance - right.distance)[0]?.candidate
      // Following was lost in between: a card with this name seen moments ago is most likely this one.
      track ??= candidates.find((candidate) => candidate.stretch !== stretch && now - candidate.lastSeen < REVISIT_MS)

      if (track) {
        Object.assign(track, {
          worldX,
          worldY,
          screenX: sighting.x,
          screenY: sighting.y,
          stretch,
          lastFrame: frame,
          lastSeen: now,
          sightings: track.sightings + 1,
          bestCost: Math.min(track.bestCost, sighting.cost),
        })
      } else {
        track = {
          id: nextId++,
          name: sighting.name,
          worldX,
          worldY,
          screenX: sighting.x,
          screenY: sighting.y,
          stretch,
          lastFrame: frame,
          lastSeen: now,
          sightings: 1,
          bestCost: sighting.cost,
          counted: false,
        }
        tracks.push(track)
      }
      assigned.set(sighting, track)

      const letters = sighting.name.replace(/[^a-z]/gi, '').length
      if (!track.counted && (track.sightings >= 2 || (track.bestCost === 0 && letters >= INSTANT_LETTERS))) {
        track.counted = true
        counted.push(track)
      }
    }

    // Forget cards from older stretches once they can no longer be revisits.
    tracks = tracks.filter((track) => track.stretch === stretch || now - track.lastSeen < REVISIT_MS).slice(-400)
    return { counted, tracks: sightings.map((sighting) => assigned.get(sighting)!) }
  }

  return {
    update,
    reset() {
      tracks = []
      frame = 0
      stretch = 0
      shiftX = 0
      shiftY = 0
    },
  }
}

export type SweepTracker = ReturnType<typeof createSweepTracker>
