export interface GameDecklistCard {
  name: string
  quantity: number
  categories: string[]
}

export interface GameDecklist {
  deckId: string
  name: string
  owner: string
  url: string
  cards: GameDecklistCard[]
}

export interface GameDocumentPlayer {
  name: string
  commander: string
  placement: number
  points: number | null
  eliminations: number | null
  commanderCasts: number | null
  decklist: GameDecklist | null
}

/** What the online table (/play/table) recorded about the game as a whole; games entered by hand have none. */
export interface GameDocumentPlayStats {
  startedAt: string | Date
  endedAt: string | Date
  /** Play time with the pauses taken out; null when tracking began mid-game. */
  durationMs: number | null
  turns: number
}

export interface GameDocument {
  gameId: string
  date: string | Date
  hidden?: boolean
  players: GameDocumentPlayer[]
  playStats?: GameDocumentPlayStats | null
}

/**
 * How long a game played on the online table lasted: its play time, or from start to end where
 * the play time is unknown. Null for games entered by hand.
 */
export function onlineGameLengthMs(playStats: GameDocumentPlayStats | null | undefined): number | null {
  if (!playStats) return null
  if (typeof playStats.durationMs === 'number' && playStats.durationMs >= 0) return playStats.durationMs
  const span = new Date(playStats.endedAt).getTime() - new Date(playStats.startedAt).getTime()
  return Number.isFinite(span) && span >= 0 ? span : null
}

/** "48 min", "1 h 05 min"; under a minute counts as one. */
export function formatGameLength(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`
}

export interface EditableGamePlayer {
  name: string
  commander: string
  placement: number
  eliminations: number | null
  commanderCasts: number | null
}
