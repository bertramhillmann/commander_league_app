export const PLAY_ZONES = {
  battlefield: 'Battlefield',
  hand: 'Hand',
  library: 'Library',
  graveyard: 'Graveyard',
  exile: 'Exile',
  command: 'Command zone',
  stack: 'Stack',
  // Private to its owner, like the hand: cards taken off the top of the library to scry or surveil.
  look: 'Scry zone',
} as const

// Stands in for a card id to move the top card of your own library without seeing it.
export const LIBRARY_TOP = 'library-top'

// The standard Magic card back, as Scryfall serves it.
export const CARD_BACK_IMAGE = 'https://backs.scryfall.io/normal/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg'

export type PlayZone = keyof typeof PLAY_ZONES

// Power/toughness counters get their own controls and read as a summed modifier.
export const PT_COUNTERS = ['+1/+1', '-1/-1'] as const

export function formatCounter({ name, value }: { name: string, value: number }) {
  if (name === '+1/+1') return `+${value}/+${value}`
  if (name === '-1/-1') return `−${value}/−${value}`
  return `${name} ${value}`
}
export type PodPick = { name: string, commander: string }
export type PlayPresence = { key: string, name: string }
// Everyone the host invited. Each player accepts, then picks their own commander.
export type PodMember = { key: string, name: string, commander: string, accepted: boolean }
export type ReadyPod = {
  id: string
  host: string
  members: PodMember[]
  ready: string[]
  starting: boolean
}

// A token a card can make, as Scryfall lists it among the card's related parts.
export type CardToken = { id: string, name: string }

// Scryfall serves every printing's front image at a path built from its id.
export function scryfallImage(id: string) {
  return /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)
    ? `https://cards.scryfall.io/normal/front/${id[0]}/${id[1]}/${id}.jpg`
    : undefined
}

export type TableCard = {
  id: string
  owner: string
  // On the battlefield: whose battlefield the card sits on. Elsewhere: who handles it.
  // Its owner can always handle it too.
  controller: string
  zone: PlayZone
  name?: string
  image?: string
  backImage?: string
  text?: string
  typeLine?: string
  tokens?: CardToken[]
  commander?: boolean
  token?: boolean
  // Times this commander was cast from the command zone; its tax is 2 per cast.
  casts?: number
  tapped: boolean
  faceDown: boolean
  transformed: boolean
  x?: number
  y?: number
  note?: string
  counters?: Array<{ name: string, value: number }>
}

export type TableCommander = { id: string, name: string, image?: string }

export type TablePlayer = {
  key: string
  name: string
  commanders: TableCommander[]
  life: number
  damage: Record<string, number>
  handCount: number
  libraryCount: number
  mulligans: number
  conceded: boolean
  // Whether the player has the table open right now.
  online?: boolean
  // The player's own playing mat: an image URL shown behind their battlefield.
  playmat?: string
  // The player taps their cards a quarter turn left (-90°) instead of right (90°).
  tapLeft?: boolean
  // Only this player can change their own life and commander damage while it is set.
  lifeLocked?: boolean
  // Counts up each time the library is shuffled, so every viewer can animate it.
  shuffles?: number
}

// Whether a player may handle a card: their own cards wherever they are, and any card on their battlefield.
export function canHandle(card: Pick<TableCard, 'owner' | 'controller'>, player: string) {
  return Boolean(player) && (card.owner === player || card.controller === player)
}

// Something everyone at the table should see happen: a die roll, the starting
// player being rolled, the seats being shuffled.
export type TableEvent = { id: string, at: number, by: string, text: string }

// One line of the game log. Card parts carry the art, so hovering the name can show the card.
export type LogPart = string | { card: string, image?: string, backImage?: string }
// kind 'turn' marks a turn change, which the log shows set apart from everything else.
export type TableLogEntry = { id: string, at: number, by: string, parts: LogPart[], kind?: 'turn' }

// A labelled rectangle a player draws on their own battlefield, such as "+1/+1 here".
// Position and size are percentages of the battlefield's play area.
export type TableArea = { id: string, owner: string, x: number, y: number, w: number, h: number, text: string }
export const AREA_TEXT_MAX = 200
export const MAX_AREAS = 20

// Asked for by one player; the game restarts once every connected player agreed.
export type RestartVote = { by: string, required: string[], accepted: string[] }

// Each viewer picks the cloth under every battlefield for themselves.
export type TableFelt = 'green' | 'ember'

export const PLAYMAT_MAX_LENGTH = 500
export const MAX_DIE_SIDES = 1000

// Only plain http(s) links are accepted as a playing mat; an empty string clears it.
// Returns null for anything else.
export function normalizePlaymat(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return ''
  if (trimmed.length > PLAYMAT_MAX_LENGTH) return null
  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.href.length <= PLAYMAT_MAX_LENGTH ? url.href : null
  } catch {
    return null
  }
}

// A running game as the Play page lists it, for rejoining or watching.
export type LiveTable = {
  id: string
  turnNumber: number
  turn: string
  spectators: number
  savedAt: number
  paused?: boolean
  players: Array<{ key: string, name: string, commander: string, conceded: boolean, online: boolean }>
}

export type TableView = {
  // Empty for a spectator, who has no seat.
  you: string
  spectator?: boolean
  spectators?: number
  players: TablePlayer[]
  cards: TableCard[]
  library?: TableCard[]
  turn: string
  turnNumber: number
  savedAt: number
  kept: boolean
  bottomRemaining: number
  // The latest table events, oldest first.
  events?: TableEvent[]
  // The stack popup is shared: anyone seated opens or closes it for the whole table.
  stackOpen?: boolean
  // The game log, oldest first.
  log?: TableLogEntry[]
  areas?: TableArea[]
  restartVote?: RestartVote
}

export type TableAction =
  | { type: 'draw' | 'shuffle' | 'mulligan' | 'keep' | 'search' | 'closeSearch' | 'untap' | 'pass' | 'concede' | 'unconcede' }
  | { type: 'look', count: number, mode?: 'scry' | 'surveil' }
  | { type: 'mill', count: number }
  | { type: 'delete', id: string }
  | { type: 'move', id: string, zone: PlayZone, controller?: string, bottom?: boolean, faceDown?: boolean, x?: number, y?: number }
  | { type: 'tap' | 'flip' | 'transform', id: string }
  | { type: 'counter', id: string, name: string, delta: number }
  | { type: 'tax', id: string, delta: number }
  | { type: 'note', id: string, note: string }
  | { type: 'token', name: string, note: string, scryfallId?: string, x?: number, y?: number }
  | { type: 'clone', id: string, x?: number, y?: number }
  | { type: 'lockLife', locked: boolean }
  | { type: 'restartVote', accept: boolean }
  | { type: 'area', x: number, y: number, w: number, h: number, text: string }
  | { type: 'areaText', id: string, text: string }
  | { type: 'areaMove', id: string, x: number, y: number }
  | { type: 'areaDelete', id: string }
  | { type: 'life', player: string, delta: number }
  | { type: 'damage', player: string, commander: string, delta: number }
  | { type: 'moveMany', cards: Array<{ id: string, x?: number, y?: number }>, zone: PlayZone, controller?: string, bottom?: boolean }
  | { type: 'tapMany', cards: Array<{ id: string }>, tapped: boolean }
  | { type: 'roll', sides: number }
  | { type: 'rollStart' | 'shuffleSeats' | 'restart' }
  | { type: 'stack', open: boolean }

export type PlayEvent =
  | { type: 'pong' }
  | { type: 'presence', active: PlayPresence[], pod: ReadyPod | null, recent?: string, tables?: LiveTable[] }
  | { type: 'launched', table: string }
  | { type: 'table', state: TableView }
  | { type: 'finished', gameId: string }
  | { type: 'deleted' }
  | { type: 'error', message: string }
  | { type: 'notice', message: string }

// eliminatedBy is the key of the player who knocked this one out, if anyone did.
export type PlayPlacement = { key: string, placement: number, eliminations: number | null, eliminatedBy?: string | null }
