/**
 * THE STANLEY PARABLE (unlock 'stanley', composables/unlocks/useStanley): the Narrator is no player and only
 * exists in the browser (composables/useChat), like Samara. Nobody can answer him. His lines are
 * here; `{name}` in them is the player's shown name.
 */
export const NARRATOR = { key: 'narrator', name: 'The Narrator' }

/** Of the app loads of a signed-in player (where the chat shows), how many bring him. */
export const STANLEY_CHANCE = 1 / 100
/** Wrong turns he guides the player back from; the next one ends the story. */
export const NARRATOR_PATIENCE = 3
/** Cards the yellow line runs through at most (fewer if fewer fit on the screen). */
export const TRAIL_CARDS = 30

/** The pages of his story, in order. */
export type StanleyPlace = 'statistics' | 'profile' | 'cardpool'

/** How he calls the pages of his story. */
export function storyPage(place: StanleyPlace, name: string) {
  if (place === 'statistics') return 'the statistics'
  if (place === 'profile') return `${name}'s own player profile`
  return `${name}'s cardpool`
}

const PAGE_NAMES: Record<string, string> = {
  'dashboard': 'the dashboard',
  'account': 'the account page',
  'cardpool': 'the league\'s cardpool',
  'dates': 'the dates',
  'gameList': 'the game list',
  'introduction': 'the introduction',
  'mmr-pod-finder': 'the Play lobby',
  'play-table-id': 'a game table',
  'players': 'the players page',
  'commanders-commanders': 'the commanders',
  'commanders-commanderName': 'a commander\'s page',
  'commanders-pairings': 'the pairings',
  'rules': 'the rules',
  'rules-banlist': 'the banlist',
  'rules-sets': 'the sets page',
  'shop': 'the shop',
  'starting-display': 'the starting display',
  'statistics': 'the statistics',
  'tickets': 'the tickets',
  'trades': 'the trades',
  'unlocks': 'the unlocks page',
}

/**
 * How he calls the page the player went to instead. `profile`: on a player's page, whose shown name
 * and tab; `own` when it is the player's own.
 */
export function wrongPage(routeName: string, name: string, profile?: { own: boolean, player: string, tab: string }) {
  if (routeName === 'players-playerId' && profile) {
    if (!profile.own) return `${profile.player}'s profile`
    if (profile.tab === 'shop') return `${name}'s shop history`
    if (profile.tab === 'cardpool') return `${name}'s cardpool`
    return `${name}'s own player profile`
  }
  return PAGE_NAMES[routeName] ?? 'this page'
}

export const NARRATOR_LINES = {
  start: (name: string) => `When ${name} opened the LCL App, he immediately went to check the statistics.`,
  profile: (name: string) => `Then ${name} thought he might want to check out his own player profile.`,
  admire: (name: string) => `${name} took a moment to admire himself. This took considerably longer than expected.`,
  cardpool: (name: string) => `Now ${name} wanted to check on his beloved cards in his cardpool.`,
  trail: (name: string) => `A yellow line ran through ${name}'s cards. It had to be followed, card by card, without touching any other.`,
  done: (name: string) => `And ${name} followed the line to its very end, exactly as it was written. The Narrator had nothing left to say.`,
  giveUp: (name: string) => `Fine. It seems ${name} wanted to write a different story. The Narrator will wait for someone else.`,
  /** Back where the story goes on: the first time, then (round the rest) the later ones. */
  back: (name: string, time: number) => {
    const lines = [
      `There we go. Back where the story wanted ${name} to be.`,
      `And just like that, ${name} remembered the plan.`,
    ]
    return time === 0 ? `Ah! Finally! Something ${name} should have done long ago.` : lines[(time - 1) % lines.length]!
  },
  /**
   * A wrong turn: on `here` instead of `goal`. The first always; `variant` picks one of the others
   * for the wrong turns after it.
   */
  guide: (name: string, here: string, goal: string, variant: number | null): string[] => {
    if (variant === null) return [`${name} was clearly confused. This was not ${here === goal ? 'the plan' : goal}.`, `Ah, my mistake, of course ${name} wanted to go to ${here} first, THEN to ${goal}.`]
    const others = [
      [`No, no. ${capital(here)} was never part of the story.`, `The story, for the record, goes on at ${goal}.`],
      [`${name} wandered off to ${here}, hoping the Narrator would not notice.`, `The Narrator noticed. ${capital(goal)}, please.`],
      [`Of course. ${capital(here)}. Exactly what the story did not need.`, `Perhaps ${name} would like to try ${goal} now?`],
    ]
    return others[variant % others.length]!
  },
  /** How many later guides there are to choose from. */
  guides: 3,
}

/** A card on the screen, by its grid row and column (components/UI/StanleyTrail). */
export type TrailTile = { id: string, row: number, column: number }
/** Steps the path search may take before it keeps the longest line it found. */
const SEARCH_STEPS = 40_000

/**
 * A line from card to card, each the next one up, down, left or right, never a card twice, as long
 * as `TRAIL_CARDS` if it can be. Depth first from random cards, trying the neighbours with the
 * fewest ways on first (so it does not wall itself in), and keeping the longest.
 */
export function trailPath(tiles: TrailTile[], goal = Math.min(TRAIL_CARDS, tiles.length)): string[] {
  const byPlace = new Map(tiles.map(tile => [`${tile.row},${tile.column}`, tile]))
  const neighbours = (tile: TrailTile) => [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([row, column]) => byPlace.get(`${tile.row + row!},${tile.column + column!}`))
    .filter((next): next is TrailTile => Boolean(next))
  let best: TrailTile[] = []
  let steps = 0
  const used = new Set<string>()
  const trail: TrailTile[] = []

  function walk(tile: TrailTile): boolean {
    steps++
    used.add(tile.id)
    trail.push(tile)
    if (trail.length > best.length) best = [...trail]
    if (trail.length >= goal) return true
    const free = (next: TrailTile) => neighbours(next).filter(other => !used.has(other.id)).length
    const options = neighbours(tile).filter(next => !used.has(next.id))
      .map(next => ({ next, ways: free(next) + Math.random() * 1.5 }))
      .sort((a, b) => a.ways - b.ways)
    for (const { next } of options) {
      if (steps > SEARCH_STEPS) break
      if (walk(next)) return true
    }
    used.delete(tile.id)
    trail.pop()
    return false
  }

  const starts = [...tiles].sort(() => Math.random() - 0.5)
  for (const start of starts) {
    if (steps > SEARCH_STEPS || best.length >= goal) break
    walk(start)
  }
  return best.map(tile => tile.id)
}


const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
