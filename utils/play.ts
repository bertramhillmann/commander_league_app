import type { InjectionKey } from 'vue'
import type { GameComment } from './gameComments'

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
  // Public, and each player's own: cards held up for the whole table to see, large over that
  // player's battlefield (controller: who put them there). The table remembers where each came from.
  highlight: 'Highlight',
} as const

// Stands in for a card id to move the top card of your own library without seeing it.
export const LIBRARY_TOP = 'library-top'

// The standard Magic card back, as Scryfall serves it.
export const CARD_BACK_IMAGE = 'https://backs.scryfall.io/normal/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg'

export type PlayZone = keyof typeof PLAY_ZONES

// Power/toughness counters get their own controls and read as a summed modifier.
export const PT_COUNTERS = ['+1/+1', '-1/-1'] as const

// A base power or toughness as typed at the table: a number, *, X, or a sum like 1+*. At most
// four characters; anything else is refused.
export const PT_VALUE = /^(?:[+-]?\d{1,3}|[*xX]|\d?[+-]?[*xX]|[*xX][+-]\d)$/
export function formatCounter({ name, value }: { name: string, value: number }) {
  if (name === '+1/+1') return `+${value}/+${value}`
  if (name === '-1/-1') return `−${value}/−${value}`
  return `${name} ${value}`
}
export type PodPick = { name: string, commander: string }
// A table this small can be played and finished, but its result is never recorded as a league game.
export const MIN_RECORDED_PLAYERS = 3
/** League games have at most this many players: a pod holds no more, and no larger game is saved. */
export const MAX_RECORDED_PLAYERS = 5
export type PlayPresence = { key: string, name: string }
// Everyone invited to the pod, or who joined it. Each player accepts, then picks their own commander.
// invitedBy: the member who sent the invitation; a player who joined on their own has none.
export type PodMember = { key: string, name: string, commander: string, accepted: boolean, invitedBy?: string }
/** An open lobby: opened without invitations, anyone may join it, up to this many players. */
export const OPEN_LOBBY_SIZE = 4
// open: an open lobby. openFor: how long it had been open, in ms, when the server sent this
// (the client anchors it to its own clock: useReadyPod lobbyOpenedAt). capacity: most players it holds.
export type ReadyPod = {
  id: string
  host: string
  members: PodMember[]
  ready: string[]
  starting: boolean
  capacity: number
  open?: boolean
  openFor?: number
}
// Someone else's pod, as everyone in the lobby sees it. joinable: not starting yet and not full.
export type LobbyPod = {
  id: string
  host: string
  members: Array<{ key: string, name: string, accepted: boolean }>
  joinable: boolean
  capacity: number
  open?: boolean
  openFor?: number
}

/** "mm:ss" for how long a lobby has been open; minutes go past 59. */
export function formatLobbyOpen(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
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
  // A foil copy from the owner's cardpool. Not shown while the card is face down.
  foil?: boolean
  // Set code (lowercase) of the owner's printing, e.g. 'trk' (server/utils/trek).
  set?: string
  // Color identity from Scryfall, e.g. ['B', 'R'] (server/utils/chandra).
  colorIdentity?: string[]
  token?: boolean
  // An entry put on the stack by name, like "Death trigger #1": it only exists on the stack
  // and is gone once it leaves it. Always a token too.
  ability?: boolean
  // Made by copying another card (Ctrl+V, "Copy onto the stack"). Always a token too.
  copy?: boolean
  // Times this commander was cast from the command zone; its tax is 2 per cast.
  casts?: number
  tapped: boolean
  // A land tapped on the battlefield: its mana shows beside its controller's portrait until it
  // untaps or the turn passes. used: which of the mana (landMana's entries, by index) is spent.
  mana?: { used: number[] }
  faceDown: boolean
  transformed: boolean
  x?: number
  y?: number
  note?: string
  counters?: Array<{ name: string, value: number }>
  // A planeswalker's printed starting loyalty ("4", "X"), from Scryfall: it enters with that
  // many loyalty counters.
  loyalty?: string
  // Printed mana cost, e.g. '{2}{B}{B}'; ' // ' between the faces of a card with two (from Scryfall,
  // server/utils/playDecks). For devotion (server/utils/boardUnlocks).
  manaCost?: string
  // Printed power of the front face ("5", "*", "1+*"), from Scryfall (server/utils/playDecks; a
  // token's from its face, server/utils/playTokens). For CRATERHOOF BEHEMOTH (server/utils/boardUnlocks).
  power?: string
  // Printed toughness of the front face, as `power` (server/utils/playDecks, playTokens). For YARGLE AND MUTANI (server/utils/yargle).
  toughness?: string
  // Rarity of the printing the player owns ('common' … 'mythic'), from Scryfall (server/utils/playDecks;
  // tokens and copies have none). For NO SECRET INGREDIENT (server/utils/playTally tallyRarePlayed).
  rarity?: string
  // Base power and toughness set at the table ("3", "*", "X"…), shown over the printed box.
  // Gone once the card leaves the battlefield.
  pt?: { power: string, toughness: string }
  // Fblthp hides on its back (unlock ARE YOU LOST TOO?, server/utils/fblthp): only while it lies
  // face down after a flip, and everyone sees him.
  fblthp?: boolean
  // THE ONE RING (server/utils/oneRing): when it was drawn in place of a card. Only in its
  // drawer's hand, and only for a few seconds.
  ring?: number
}

/** What became of the One Ring (server/utils/oneRing), shown to the whole table for a few seconds. */
export type RingEvent = { id: string, outcome: 'dropped' | 'kept', by: string, image: string }

/** The table page's handler for a click on Fblthp (TableCard.fblthp), for components/games/PlayCard. */
export const FBLTHP_CLICK: InjectionKey<(cardId: string) => void> = Symbol('play:fblthp')

export type TableCommander = { id: string, name: string, image?: string }

export type TablePlayer = {
  key: string
  name: string
  commanders: TableCommander[]
  // The commander the league records for this seat (a second "Atraxa (2)" deck plays Atraxa).
  commanderName?: string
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
  // The sleeve on the backs of this player's cards, saved for the commander they play here.
  sleeve?: TableSleeve
  // The player places their lands by hand. Otherwise their lands line up along the near
  // edge of their battlefield, and dragging one only changes their order.
  manualLands?: boolean
  // Only this player can change their own life and commander damage while it is set.
  lifeLocked?: boolean
  // Counts up each time the library is shuffled, so every viewer can animate it.
  shuffles?: number
  // Mana the player added by hand (a ritual, a mana rock, a treasure), shown with the mana of
  // their tapped lands until the turn passes. used: spent.
  extraMana?: ExtraMana[]
}
export type ExtraMana = { id: string, type: ManaType, used?: boolean }
export const MAX_EXTRA_MANA = 40

// Whether a player may handle a card: their own cards wherever they are, and any card on their battlefield.
export function canHandle(card: Pick<TableCard, 'owner' | 'controller'>, player: string) {
  return Boolean(player) && (card.owner === player || card.controller === player)
}

// Whether a player may change a card: whatever they may handle, and anything on the stack, so
// whoever resolves or counters a spell can move it, flip it or note it. Seeing a face-down card
// still goes by canHandle.
export function canEdit(card: Pick<TableCard, 'owner' | 'controller' | 'zone'>, player: string) {
  return canHandle(card, player) || (Boolean(player) && card.zone === 'stack')
}
// What anyone may do to someone else's card on the stack; holding it up or its tax stay with its player.
export const STACK_EDITS = ['move', 'flip', 'transform', 'note', 'delete'] as const

// Something everyone at the table should see happen: a die roll, the starting
// player being rolled, the seats being shuffled.
export type TableEvent = { id: string, at: number, by: string, text: string }

// One line of the game log. Card parts carry the art, so hovering the name can show the card.
export type LogPart = string | { card: string, image?: string, backImage?: string }
// kind 'turn' marks a turn change, which the log shows set apart from everything else; turn
// names the player whose turn it starts. kind 'table' marks a line from the table settings
// (rolls, seating, the turn timer) rather than the game. active marks a line by the player on turn.
// A life change made with Ping all or Ping opponents; its log line shows that button's icon.
// details: a line that counts cards ("moved 3 creatures to the graveyard") names them here, one
// item each, for the log to show when the line is opened out.
export type LifePing = 'all' | 'opponents'
export type TableLogEntry = { id: string, at: number, by: string, parts: LogPart[], kind?: 'turn' | 'table', turn?: string, active?: boolean, ping?: LifePing, details?: LogPart[][] }

// A labelled rectangle a player draws on their own battlefield, such as "+1/+1 here".
// Position and size are percentages of the battlefield's play area.
export type TableArea = { id: string, owner: string, x: number, y: number, w: number, h: number, text: string }
export const AREA_TEXT_MAX = 200
export const MAX_AREAS = 20

// A freehand line drawn with the pencil. It lies on one battlefield (`seat`), under the cards
// and over the areas there; `by` is who drew it. points: x0, y0, x1, y1, … in percent of that
// play area, like card positions. A stroke across several battlefields is one line on each.
export type TableLine = { id: string, by: string, seat: string, color: string, width: number, points: number[] }
export const LINE_COLORS = ['#f4efe6', '#f0c24b', '#ff9440', '#ff5a4d', '#62d26f', '#5ab4ff', '#c58bff', '#141210'] as const
// In table pixels: a battlefield is 1200 wide.
export const LINE_WIDTHS = [3, 6, 12] as const
export const MAX_LINE_POINTS = 150
// One stroke can cross this many battlefields (or the same one several times).
export const MAX_LINE_PIECES = 8
// Per player, on the whole table: their oldest lines make room for new ones.
export const MAX_LINES = 40
export const MAX_LINES_POINTS = 2400

// Asked for by one player; the game restarts once every connected player agreed.
export type RestartVote = { by: string, required: string[], accepted: string[] }

// A result proposed by one player; it is recorded once every connected player confirmed it.
// comments: what the asker and the players who confirmed wrote about the game, saved with it.
export type FinishVote = { by: string, required: string[], accepted: string[], placements: PlayPlacement[], comments?: GameComment[] }

// How long the table is asked whether anyone acts in the end step before the turn passes.
export const END_STEP_MS = 3000

// The end of a turn, put to the other players before the turn passes. While open, everyone
// in asked may answer; whoever wants to respond holds the turn until they are done.
export type EndStep = {
  // The player whose turn ends.
  by: string
  open: boolean
  asked: string[]
  answered: string[]
  responding: string[]
}

// Each viewer picks the cloth under every battlefield for themselves.
export const TABLE_FELTS = ['green', 'blue', 'slate', 'ember'] as const
export type TableFelt = typeof TABLE_FELTS[number]
export const TABLE_FELT_LABELS: Record<TableFelt, string> = { green: 'Green felt', blue: 'Blue felt', slate: 'Slate', ember: 'Ember' }

// The grid a player's own cards snap to when they move them, in parts of a card: 0 puts a card
// exactly where it is let go. Each player picks their own; the others see the cards where they land.
export const SNAP_GRIDS = [0, 0.25, 0.5, 1] as const
export type SnapGrid = typeof SNAP_GRIDS[number]
export const SNAP_GRID_LABELS: Record<SnapGrid, string> = { 0: 'Off', 0.25: '¼ card', 0.5: '½ card', 1: '1 card' }

// How your piles lie, from Stack, the battlefield sort and a card dropped on another: straight
// down, each card a little lower than the one under it, or fanned, a little lower and to the right.
export const STACK_STYLES = ['straight', 'fanned'] as const
export type StackStyle = typeof STACK_STYLES[number]
export const STACK_STYLE_LABELS: Record<StackStyle, string> = { straight: 'Straight down', fanned: 'Fanned out' }

// After how many whole seconds without input the table's HUD fades (your view setting).
export const HUD_FADE_DEFAULT_S = 3
export const HUD_FADE_MIN_S = 1
export const HUD_FADE_MAX_S = 60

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

// A card sleeve: art on the back of a player's cards instead of the Magic card back, framed
// by a black or white border. Saved per player and commander.
export const SLEEVE_BORDERS = ['black', 'white'] as const
export type SleeveBorder = typeof SLEEVE_BORDERS[number]
export type TableSleeve = { image: string, border: SleeveBorder }

// A sleeve from a browser, checked; undefined clears the sleeve, null means it is invalid.
export function normalizeSleeve(value: unknown): TableSleeve | undefined | null {
  if (value === null || value === undefined) return undefined
  if (typeof value !== 'object') return null
  const { image, border } = value as Record<string, unknown>
  const url = normalizePlaymat(image)
  if (url === null) return null
  if (!url) return undefined
  return { image: url, border: border === 'white' ? 'white' : 'black' }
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

// A hand another player is showing you: the cards it held when they showed it, as long as
// they are still in that hand. Showing ends when either of you closes it, or with the round.
export type HandReveal = { by: string, cards: TableCard[] }

export type TableView = {
  // Empty for a spectator, who has no seat.
  you: string
  spectator?: boolean
  spectators?: number
  players: TablePlayer[]
  cards: TableCard[]
  library?: TableCard[]
  // The basic lands in your own library, by name, for searching one out without opening it.
  basics?: Array<{ name: string, count: number, image?: string }>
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
  lines?: TableLine[]
  // Creatures declared as attacking: card id → the player they attack (the attacker is the
  // card's controller). Cleared when the turn passes.
  attacks?: Record<string, string>
  // The One Ring was just dropped or kept (components/games/OneRingEvent).
  ringEvent?: RingEvent
  // A basic land just searched out of a library into its owner's hand, shown face up to everyone
  // on its way. card: its id; id: this search, so the same card fetched twice still shows twice.
  fetched?: FetchedBasic
  restartVote?: RestartVote
  finishVote?: FinishVote
  // leftMs: what is left of the time to answer, as of this message.
  endStep?: EndStep & { leftMs: number }
  // Hands other players are showing you.
  revealed?: HandReveal[]
  // The players your own hand is shown to, by key.
  shownTo?: string[]
  // Marked hand cards you can see, your own and those shown to you: card id → key of the
  // player who marked it. Marks go when the card leaves the hand, and with the round.
  marks?: Record<string, string>
  // Only while the table plays with a turn timer: its limit, and how long the current turn has
  // run as of this message.
  turnTimer?: { minutes: number, elapsedMs: number }
  // How long the current turn has run, as of this message: timer or not.
  turnElapsedMs?: number
}

export type TableAction =
  | { type: 'draw' | 'shuffle' | 'mulligan' | 'keep' | 'search' | 'closeSearch' | 'untap' | 'pass' | 'concede' | 'unconcede' }
  | { type: 'look', count: number, mode?: 'scry' | 'surveil' }
  | { type: 'mill', count: number }
  // Search your library for a basic land by name, put it into your hand or onto the battlefield, then shuffle.
  | { type: 'fetchBasic', name: string, zone: 'hand' | 'battlefield' }
  | { type: 'delete', id: string }
  | { type: 'move', id: string, zone: PlayZone, controller?: string, bottom?: boolean, faceDown?: boolean, x?: number, y?: number }
  | { type: 'tap' | 'flip' | 'transform', id: string }
  // Marks one mana of a tapped land as spent, or takes the mark off again.
  | { type: 'mana', id: string, unit: number }
  // Adds one mana of a type to your own pool by hand, until the turn passes.
  | { type: 'addMana', mana: ManaType }
  // One of the mana you added: marked spent or not (toggled), or taken away (remove).
  | { type: 'extraMana', id: string, remove?: boolean }
  // Into your highlight zone (LIBRARY_TOP: the top card of your library), or, for a card already
  // in it, back to where it was taken from, as it lay there.
  | { type: 'highlight', id: string }
  | { type: 'counter', id: string, name: string, delta: number }
  | { type: 'tax', id: string, delta: number }
  | { type: 'note', id: string, note: string }
  // Base power and toughness of a battlefield card; both empty takes it off.
  | { type: 'pt', id: string, power: string, toughness: string }
  | { type: 'token', name: string, note: string, scryfallId?: string, x?: number, y?: number }
  | { type: 'clone', id: string, x?: number, y?: number, zone?: 'battlefield' | 'stack' }
  | { type: 'stackItem', name: string }
  | { type: 'lockLife', locked: boolean }
  | { type: 'restartVote', accept: boolean }
  // Answers the end-step question; false also says a response is done.
  | { type: 'endStep', respond: boolean }
  | { type: 'area', x: number, y: number, w: number, h: number, text: string }
  | { type: 'areaText', id: string, text: string }
  | { type: 'areaMove', id: string, x: number, y: number, w?: number, h?: number }
  | { type: 'areaDelete', id: string }
  // Your creatures on the battlefield attack another player; attackClear takes those given, or
  // all of yours, out of combat again.
  | { type: 'attack', ids: string[], target: string }
  | { type: 'attackClear', ids?: string[] }
  // One pencil stroke, as a line for each battlefield it crosses.
  | { type: 'line', color: string, width: number, lines: Array<{ seat: string, points: number[] }> }
  // Lines you drew, and anyone's on your own battlefield.
  | { type: 'lineErase', ids: string[] }
  | { type: 'lineClear' }
  | { type: 'life', player: string, delta: number, ping?: LifePing }
  | { type: 'damage', player: string, commander: string, delta: number }
  | { type: 'moveMany', cards: Array<{ id: string, x?: number, y?: number }>, zone: PlayZone, controller?: string, bottom?: boolean, discardHand?: true }
  | { type: 'tapMany', cards: Array<{ id: string }>, tapped: boolean }
  | { type: 'roll', sides: number }
  | { type: 'rollStart' | 'shuffleSeats' | 'restart' }
  | { type: 'stack', open: boolean }
  | { type: 'stackOrder', id: string, index: number }
  // The table picks one card of your hand at random and puts it into your graveyard.
  | { type: 'discardRandom' }
  // Show your hand to another player; either of you can end it.
  | { type: 'revealHand', to: string }
  | { type: 'endReveal', by: string, to: string }
  // Mark a card in a hand shown to you, or take the mark off again.
  | { type: 'markHandCard', id: string }
  // Sets the table's turn timer, in minutes; 0 turns it off.
  | { type: 'turnTimer', minutes: number }

export type FetchedBasic = { id: string, by: string, card: string, name: string, image?: string }

export type PlayEvent =
  | { type: 'pong' }
  // active: the app is open and visible. playing: keys of players at the table of a running game.
  | { type: 'presence', active: PlayPresence[], playing: string[], pod: ReadyPod | null, pods?: LobbyPod[], recent?: string, tables?: LiveTable[] }
  | { type: 'launched', table: string }
  // THERE IS NO COW LEVEL (server/utils/cowLevel): the table the visitor is taken to.
  | { type: 'cow-level', table: string }
  | { type: 'table', state: TableView }
  // No gameId: the game ended without a record (fewer than MIN_RECORDED_PLAYERS players).
  | { type: 'finished', gameId?: string }
  | { type: 'deleted' }
  | { type: 'error', message: string }
  | { type: 'notice', message: string }
  | { type: 'cursor', player: string, spot: CursorSpot | null, drag?: CursorDrag }
  | TableEmote
  | { type: 'tableChat', message: TableChatMessage }
  // Whether spectators may write in the public chat: on joining the table (with the messages so
  // far) and whenever a player changes it.
  | { type: 'tableChatState', spectators: boolean, messages?: TableChatMessage[] }

// ── The table's public chat ─────────────────────────────────────────────────
// Everyone at the table reads it. The players write in it, and the spectators too once any player
// lets them (off at first). It passes through the table's server, which keeps it in memory only,
// while the table is open: it is never saved with the game.
export const TABLE_CHAT_LENGTH = 500
// by, name: the writer's key and internal name. system: not written but a notice, "<name> <text>"
// (who let spectators write).
export type TableChatMessage = { id: string, at: number, by: string, name: string, text: string, spectator?: true, system?: true }
// The public chat's text as it is sent; empty when there is nothing to send.
export function normalizeTableChat(value: unknown) {
  return typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim().slice(0, TABLE_CHAT_LENGTH) : ''
}

// ── Live cursors ────────────────────────────────────────────────────────────
// Every player lays the seats out differently and has their own zoom, so a cursor travels
// as a place on the table instead of a point on screen: a position on a seat's play area,
// measured like card positions, or one of the piles it points at.
export const CURSOR_ZONES = ['graveyard', 'exile', 'library', 'command', 'hand', 'stack'] as const
export type CursorZone = typeof CURSOR_ZONES[number]
export type CursorSpot =
  | { seat: string, x: number, y: number }
  | { seat?: string, zone: CursorZone }
// The card a player is dragging, with where they hold it as a fraction of its size. Without
// an id it shows as a card back: the card is hidden from the table until it lands.
export type CursorDrag = { id?: string, gx: number, gy: number }
// Cursors leave the play area a little, over the felt around it, but no further.
const CURSOR_REACH = 25

function fraction(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : undefined
}

// A cursor message from a browser, checked and trimmed to what the table relays; undefined if invalid.
export function normalizeCursor(value: Record<string, unknown>, seats: readonly string[]): { spot: CursorSpot | null, drag?: CursorDrag } | undefined {
  const raw = value.spot as Record<string, unknown> | null | undefined
  if (raw === null || raw === undefined) return { spot: null }
  if (typeof raw !== 'object') return undefined
  const seat = typeof raw.seat === 'string' && seats.includes(raw.seat) ? raw.seat : undefined
  let spot: CursorSpot
  if (typeof raw.zone === 'string') {
    const zone = CURSOR_ZONES.find(entry => entry === raw.zone)
    if (!zone || (zone !== 'stack' && !seat)) return undefined
    spot = zone === 'stack' ? { zone } : { seat, zone }
  } else {
    const x = typeof raw.x === 'number' && Number.isFinite(raw.x) ? raw.x : NaN
    const y = typeof raw.y === 'number' && Number.isFinite(raw.y) ? raw.y : NaN
    if (!seat || Number.isNaN(x) || Number.isNaN(y)) return undefined
    const fit = (n: number) => Math.round(Math.min(100 + CURSOR_REACH, Math.max(-CURSOR_REACH, n)) * 100) / 100
    spot = { seat, x: fit(x), y: fit(y) }
  }
  const drag = value.drag as Record<string, unknown> | undefined
  if (!drag || typeof drag !== 'object') return { spot }
  const gx = fraction(drag.gx)
  const gy = fraction(drag.gy)
  if (gx === undefined || gy === undefined) return { spot }
  const id = typeof drag.id === 'string' && drag.id.length <= 80 ? drag.id : undefined
  return { spot, drag: id ? { id, gx, gy } : { gx, gy } }
}

// ── Table extras: the turn timer and emotes ─────────────────────────────────

// A soft limit: the clock turns red and the others may nudge, but nothing passes by itself.
export const TURN_TIMER_MINUTES = [2, 3, 5, 8, 10] as const

// Quick reactions, shown for a few seconds at the sender's portrait. Never stored or logged.
export const TABLE_EMOTES = {
  nice: { icon: '👍', label: 'Nice play' },
  haha: { icon: '😂', label: 'Haha' },
  wow: { icon: '😱', label: 'No way!' },
  think: { icon: '🤔', label: 'Thinking…' },
  // Louder than the rest: everyone hears it and it shakes, so nobody plays on past it.
  wait: { icon: '✋', label: 'Wait! I respond' },
  sorry: { icon: '🙏', label: 'Sorry!' },
  rip: { icon: '💀', label: 'RIP' },
  salt: { icon: '🧂', label: 'Salty' },
  gg: { icon: '🏆', label: 'Good game' },
} as const
// Aimed at another seated player: they fly from the sender's seat to the target's.
export const AIMED_EMOTES = {
  deal: { icon: '🤝', label: 'Deal?' },
  coming: { icon: '⚔️', label: "I'm coming for you" },
  eyes: { icon: '👀', label: 'Watching you' },
  tomato: { icon: '🍅', label: 'Throw a tomato' },
  hurry: { icon: '⏳', label: 'Your move…' },
} as const
// What spectators may send: they cheer from the stands, they do not take part.
export const SPECTATOR_EMOTES = ['nice', 'haha', 'wow', 'rip', 'salt', 'gg'] as const satisfies ReadonlyArray<TableEmoteId>
export type TableEmoteId = keyof typeof TABLE_EMOTES
export type AimedEmoteId = keyof typeof AIMED_EMOTES
// ping marks a spot on the table for everyone, like pointing at it across a real one.
export type EmoteId = TableEmoteId | AimedEmoteId | 'ping'
export type EmoteRequest = { emote: EmoteId, to?: string, spot?: CursorSpot }
// by: the sender's key; name: shown for spectators, who have no seat to show it at.
export type TableEmote = { type: 'emote', id: string, by: string, name: string, spectator?: boolean } & EmoteRequest

export function emoteInfo(emote: EmoteId): { icon: string, label: string } {
  if (emote === 'ping') return { icon: '📍', label: 'Look here' }
  return emote in TABLE_EMOTES ? TABLE_EMOTES[emote as TableEmoteId] : AIMED_EMOTES[emote as AimedEmoteId]
}

// An emote message from a browser, checked against who sends it; undefined if it is not allowed.
export function normalizeEmote(value: Record<string, unknown>, sender: string, seats: readonly string[], spectator: boolean): EmoteRequest | undefined {
  const emote = value.emote
  if (typeof emote !== 'string') return undefined
  if (spectator) return (SPECTATOR_EMOTES as readonly string[]).includes(emote) ? { emote: emote as TableEmoteId } : undefined
  if (Object.hasOwn(TABLE_EMOTES, emote)) return { emote: emote as TableEmoteId }
  if (Object.hasOwn(AIMED_EMOTES, emote)) {
    const to = value.to
    if (typeof to !== 'string' || to === sender || !seats.includes(to)) return undefined
    return { emote: emote as AimedEmoteId, to }
  }
  if (emote === 'ping') {
    const spot = normalizeCursor({ spot: value.spot }, seats)?.spot
    return spot ? { emote, spot } : undefined
  }
  return undefined
}

// eliminatedBy is the key of the player who knocked this one out, if anyone did.
export type PlayPlacement = { key: string, placement: number, eliminations: number | null, eliminatedBy?: string | null }

// ── Lands placed in a row ───────────────────────────────────────────────────

const BASIC_LAND_NAMES = new Set(['plains', 'island', 'swamp', 'mountain', 'forest', 'wastes'].flatMap(name => [name, `snow-covered ${name}`]))

// Whether a battlefield card shows a land: the face it shows, for double-faced cards. Land
// creatures attack and block, so they stay where their player puts them.
export function isLandCard(card: Pick<TableCard, 'name' | 'typeLine' | 'faceDown' | 'transformed'>) {
  if (card.faceDown) return false
  if (!card.typeLine) return BASIC_LAND_NAMES.has(card.name?.toLowerCase() ?? '')
  const faces = card.typeLine.split(' // ')
  const face = (card.transformed ? faces[1] : undefined) ?? faces[0]!
  return /\bLand\b/.test(face) && !/\bCreature\b/.test(face)
}

// Whether a land always enters tapped, by its rules text: "This land enters tapped." Lands that
// enter tapped only sometimes ("…unless you control…", "If you don't, it enters tapped") are
// left for their player to tap.
export function entersTapped(card: Pick<TableCard, 'name' | 'typeLine' | 'text' | 'faceDown' | 'transformed'>) {
  if (!card.text || !isLandCard(card)) return false
  return card.text.split(/[.\n]/).some((sentence) => {
    const line = sentence.trim().toLowerCase()
    return /^[^,;]*\benters (?:the battlefield )?tapped$/.test(line)
      && !/\b(?:if|unless|may|when|whenever|lands|creatures|permanents)\b/.test(line)
  })
}

// Whether a card is a basic land: its type line says so, or, without one, its name does.
export function isBasicLandCard(card: Pick<TableCard, 'name' | 'typeLine'>) {
  if (card.typeLine) return /\bBasic\b/.test(card.typeLine) && /\bLand\b/.test(card.typeLine)
  return BASIC_LAND_NAMES.has(card.name?.toLowerCase() ?? '')
}

// ── Mana from tapped lands ──────────────────────────────────────────────────

// Mana symbols are sorted in this order: the colour pie, then colourless.
export const MANA_TYPES = ['W', 'U', 'B', 'R', 'G', 'C'] as const
export type ManaType = typeof MANA_TYPES[number]
const BASIC_MANA: Record<string, ManaType> = { plains: 'W', island: 'U', swamp: 'B', mountain: 'R', forest: 'G', wastes: 'C' }
const MAX_LAND_MANA = 4

// What one tap of a land makes: an entry for each mana, listing the types it can be (one, or a
// choice, like Watery Grave's U or B). "Any colour" means the colours of the controller's
// commanders. A land with several mana abilities taps for one of them: one entry with all their
// types. Lands that make no mana (fetch lands, Maze of Ith) give none.
export function landMana(card: Pick<TableCard, 'name' | 'typeLine' | 'text' | 'colorIdentity' | 'transformed'>, deckColors: readonly string[]): ManaType[][] {
  const sorted = (types: Iterable<string>) => { const set = new Set(types); return MANA_TYPES.filter(type => set.has(type)) }
  const basicTypes = (line: string) => Object.entries(BASIC_MANA).filter(([type]) => new RegExp(`\\b${type}\\b`, 'i').test(line)).map(([, mana]) => mana)
  const faces = (card.typeLine ?? '').split(' // ')
  const face = (card.transformed ? faces[1] : undefined) ?? faces[0]!
  // Double-faced cards have no rules text of their own: their basic types, else their colour identity.
  const text = card.transformed ? undefined : card.text
  if (!text) {
    const found = sorted(card.typeLine ? basicTypes(face) : basicTypes(card.name ?? ''))
    if (found.length) return [found]
    const identity = sorted(card.colorIdentity ?? [])
    return identity.length ? [identity] : card.typeLine ? [] : [['C']]
  }
  const any = deckColors.length ? deckColors : MANA_TYPES.slice(0, 5)
  const clauses = [...text.matchAll(/\badd\b([^.\n]*)/gi)].flatMap(([, made = '']) => {
    const symbols = [...made.matchAll(/\{([WUBRGC])\}/gi)].map(([, symbol = '']) => symbol.toUpperCase())
    const anyColor = /\bany (?:one )?(?:color|type)\b|\bchosen color\b|\bcolor identity\b|\bcombination of colors\b/i.test(made)
    if (!symbols.length && !anyColor) return []
    // "{G} or {U}", "any color": one mana, of a choice of types. "{W}{U}", "{C}{C}": each its own.
    if (anyColor || /\bor\b/i.test(made)) return [[sorted([...symbols, ...(anyColor ? any : [])])]]
    return [symbols.slice(0, MAX_LAND_MANA).map(symbol => [symbol as ManaType])]
  })
  if (clauses.length > 1) return [sorted(clauses.flat(2))]
  if (clauses.length) return clauses[0]!
  const found = sorted(basicTypes(face))
  return found.length ? [found] : []
}

// Lands in their row, left to right. A land's x only keeps its place in the order; one
// without a place goes last.
export function landOrder<T extends Pick<TableCard, 'x'>>(lands: T[]) {
  return [...lands].sort((a, b) => (a.x ?? 1e9) - (b.x ?? 1e9))
}

// Where each of `count` lands in a row sits, as percentages of the play area like a card's x
// and y (y measured from the edge nearest the land's owner). w and h are a card's width and
// height in percent of the play area's width and height; bottom is the room left below the row,
// in percent of the height. The row is centred along the near edge; neighbours leave room to tap without touching, and move closer as the row grows, so
// every land still fits, overlapping once tapped.
const TAPPED_WIDTH = 1.397
export function landSlots(count: number, w: number, h: number, bottom = 2) {
  const tapped = w * TAPPED_WIDTH
  const step = count > 1 ? Math.max(w * 0.1, Math.min(tapped + w * 0.12, (98 - tapped) / (count - 1))) : 0
  const left = (100 - (count - 1) * step - w) / 2
  const y = Math.max(0, 100 - h - bottom)
  return Array.from({ length: count }, (_, index) => ({ x: Math.min(Math.max(0, 100 - w), Math.max(0, left + index * step)), y }))
}

// ── Keeping cards off the life tile ─────────────────────────────────────────

// A rectangle on a play area in percent, like a card's x and y: left, top, right, bottom.
export type FieldBox = { x0: number, y0: number, x1: number, y1: number }

// Where an element on screen lies on a play area, in percent of the area, its y measured as the
// seat measures it (from the bottom on a mirrored seat), with a little room around it. Nothing
// when it does not reach into the area.
export function boxOnArea(box: DOMRect, area: DOMRect, mirrored: boolean, margin = 4): FieldBox | undefined {
  if (!area.width || !area.height || !box.width) return undefined
  const left = (box.left - margin - area.left) / area.width * 100
  const right = (box.right + margin - area.left) / area.width * 100
  const top = mirrored
    ? (area.bottom - box.bottom - margin) / area.height * 100
    : (box.top - margin - area.top) / area.height * 100
  const bottom = top + (box.height + margin * 2) / area.height * 100
  if (right <= 0 || left >= 100 || bottom <= 0 || top >= 100) return undefined
  return { x0: left, y0: top, x1: right, y1: bottom }
}

// The ground a card covers, in percent of the play area, from its x and y and the size of an
// upright card there: a tapped card lies on its side around its centre.
function cardFootprint(spot: { x: number, y: number }, size: { w: number, h: number }, tapped?: boolean) {
  if (!tapped) return { x0: spot.x, y0: spot.y, x1: spot.x + size.w, y1: spot.y + size.h }
  const w = size.w * TAPPED_WIDTH
  const h = size.h / 1.397
  const cx = spot.x + size.w / 2
  const cy = spot.y + size.h / 2
  return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 }
}

// A card's place, moved the shortest way off the box (past it below, or beside it) when it
// would lie over or under it, and kept inside the play area. A card that cannot get clear
// stays where it is.
export function clearOfBox(spot: { x: number, y: number }, size: { w: number, h: number }, box: FieldBox | undefined, tapped?: boolean) {
  if (!box) return spot
  const foot = cardFootprint(spot, size, tapped)
  if (foot.x1 <= box.x0 || foot.x0 >= box.x1 || foot.y1 <= box.y0 || foot.y0 >= box.y1) return spot
  const maxX = Math.max(0, 100 - size.w)
  const maxY = Math.max(0, 100 - size.h)
  const moves = [
    { x: 0, y: box.y1 - foot.y0 },
    { x: 0, y: box.y0 - foot.y1 },
    { x: box.x1 - foot.x0, y: 0 },
    { x: box.x0 - foot.x1, y: 0 },
  ].filter(move => {
    const x = spot.x + move.x
    const y = spot.y + move.y
    return x >= -0.01 && x <= maxX + 0.01 && y >= -0.01 && y <= maxY + 0.01
  })
  const best = moves.sort((a, b) => Math.abs(a.x) + Math.abs(a.y) - Math.abs(b.x) - Math.abs(b.y))[0]
  return best ? { x: spot.x + best.x, y: spot.y + best.y } : spot
}

// Cards put down together keep their layout: the whole group moves the least way that clears
// the box and stays inside the play area. If no such way exists, each card that lies on the box
// moves off it by itself. tapped tells which of them lie on their side.
export function clearAllOfBox<T extends { id: string, x: number, y: number }>(spots: T[], size: { w: number, h: number }, box: FieldBox | undefined, tapped?: (id: string) => boolean): T[] {
  const round = (value: number) => Math.round(value * 100) / 100
  const shifted = (dx: number, dy: number) => spots.map(spot => ({ ...spot, x: round(spot.x + dx), y: round(spot.y + dy) }))
  if (!box) return shifted(0, 0)
  const maxX = Math.max(0, 100 - size.w)
  const maxY = Math.max(0, 100 - size.h)
  const single = spots.map(spot => clearOfBox(spot, size, box, tapped?.(spot.id)))
  const offsets = single.map((spot, index) => ({ x: spot.x - spots[index]!.x, y: spot.y - spots[index]!.y }))
    .filter(offset => offset.x || offset.y)
  if (!offsets.length) return shifted(0, 0)
  // Moving the group by any one card's way off the box: the smallest that clears them all.
  const fits = (dx: number, dy: number) => spots.every((spot) => {
    const x = spot.x + dx
    const y = spot.y + dy
    if (x < -0.01 || x > maxX + 0.01 || y < -0.01 || y > maxY + 0.01) return false
    const moved = clearOfBox({ x, y }, size, box, tapped?.(spot.id))
    return moved.x === x && moved.y === y
  })
  const best = offsets
    .flatMap(offset => [offset, { x: offset.x, y: 0 }, { x: 0, y: offset.y }])
    .filter(offset => offset.x || offset.y)
    .sort((a, b) => Math.abs(a.x) + Math.abs(a.y) - Math.abs(b.x) - Math.abs(b.y))
    .find(offset => fits(offset.x, offset.y))
  if (best) return shifted(best.x, best.y)
  return spots.map((spot, index) => ({ ...spot, x: round(single[index]!.x), y: round(single[index]!.y) }))
}

// ── Attacking ───────────────────────────────────────────────────────────────

// What an area's name does to the power of a creature lying in it: "+1/+1", "+2/0" or "-1/-1"
// change it (a sign on either half makes it a change), "1/1 cowards" sets its base power.
// Several in one name all count; of several base values the last one wins.
export function areaPowerEffect(text: string): { base?: number, delta: number } {
  let base: number | undefined
  let delta = 0
  for (const [, powerSign = '', power = '', toughnessSign = ''] of text.replace(/−/g, '-').matchAll(/(?<![\w/])([+-]?)(\d{1,3})\s*\/\s*([+-]?)\d{1,3}(?![\w/])/g)) {
    if (powerSign || toughnessSign) delta += (powerSign === '-' ? -1 : 1) * Number(power)
    else base = Number(power)
  }
  return { base, delta }
}

const WHOLE_POWER = /^[+-]?\d+$/
/**
 * The damage an attacking creature deals as it stands, or null when its power cannot be told
 * ("*", X, a back face's unknown power). Base power: set by an area it lies in ("1/1 cowards"),
 * else set at the table, else printed (a face-down card is a 2/2). Then every area's change
 * ("+1/+1", "+2/0", "-1/-1") and its counters named like "+1/+1" or "+2/+0". Never below 0.
 * areas: those on the creature's battlefield, size: a card's size there in percent, as areas
 * and card places are measured; a card lies in an area when its middle does.
 */
export function attackDamage(card: Pick<TableCard, 'power' | 'pt' | 'faceDown' | 'transformed' | 'counters' | 'x' | 'y'>, areas: readonly TableArea[], size?: { w: number, h: number }) {
  const cx = card.x === undefined || !size ? undefined : card.x + size.w / 2
  const cy = card.y === undefined || !size ? undefined : card.y + size.h / 2
  const effects = cx === undefined || cy === undefined
    ? []
    : areas.filter(area => cx >= area.x && cx <= area.x + area.w && cy >= area.y && cy <= area.y + area.h).map(area => areaPowerEffect(area.text))
  const areaBase = effects.findLast(effect => effect.base !== undefined)?.base
  const printed = card.pt?.power ?? (card.faceDown ? '2' : card.transformed ? undefined : card.power)
  const base = areaBase ?? (printed && WHOLE_POWER.test(printed.trim()) ? Number(printed.trim()) : undefined)
  if (base === undefined) return null
  const counters = (card.counters ?? []).reduce((sum, { name, value }) => {
    const match = /^([+-])(\d{1,3})\/[+-]?\d{1,3}$/.exec(name.replace(/−/g, '-').trim())
    return match ? sum + (match[1] === '-' ? -1 : 1) * Number(match[2]) * value : sum
  }, 0)
  return Math.max(0, base + effects.reduce((sum, effect) => sum + effect.delta, 0) + counters)
}
