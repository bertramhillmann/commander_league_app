import { randomInt, randomUUID } from 'node:crypto'
import {
  AREA_TEXT_MAX, END_STEP_MS, LIBRARY_TOP, LINE_COLORS, LINE_WIDTHS, MAX_AREAS, MAX_DIE_SIDES, MAX_LINES, MAX_LINES_POINTS, MAX_LINE_PIECES, MAX_LINE_POINTS,
  PLAY_ZONES, STACK_EDITS, TURN_TIMER_MINUTES, canEdit, canHandle, entersTapped, isBasicLandCard, isLandCard, scryfallImage,
  type EndStep, type FinishVote, type LiveTable, type LogPart, type PlayPlacement, type PlayZone, type RestartVote, type TableArea, type TableCard, type TableLine,
  type TableEvent, type TableLogEntry, type TablePlayer, type TableSleeve, type TableView, type RingEvent, type FetchedBasic,
  PT_VALUE, MANA_TYPES, MAX_EXTRA_MANA,
} from '../../utils/play'
import { commanderIdentityName } from '../../utils/deckLinks'
import { normalizeGameComment } from '../../utils/gameComments'
import { formatPlayerName } from '../../utils/playerNames'
import { noteMayonnaise } from './mayonnaise'
import { noteSaitama } from './saitama'
import { noteYargle } from './yargle'
import { noteVorinclex } from './vorinclex'
import { noteImprobableFlip } from './improbable'
import { noteStackSpell } from './narset'
import { noteGraveReturn } from './muldrotha'
import { noteFinalForm } from './goku'
import { beforeAction, finalTally, tallyAction, tallyChanges, tallyCommanderEntry, tallyCommanderRemoval, tallyCommanderReturn, tallyGraveyardCard, tallyLandTap, tallyRarePlayed, tallyTokenDeleted, isCreatureToken, tallyLifeLock, tallyLifeTouched, type PlayerTally, type TallyState } from './playTally'
import { knownTokenFace } from './playTokens'
import { noteOwnCommanderDamage } from './brute'
import { noteCommanderDamage } from './sniper'
import { isCreature, isVehicle, noteBoard } from './boardUnlocks'
import { noteLeeroy } from './leeroy'
import { noteTallyUnlocks } from './tallyUnlocks'
import { noteCommanderMove } from './rick'
import { noteReanimation } from './liliana'
import { noteSpellMove } from './chandra'
import { noteCommanderExile } from './karn'
import { noteIslandDiscarded } from './castAway'
import { hideFblthp } from './fblthp'
import { noteFieldDrag } from './wanderer'
import { noteCommanderRoundTrip } from './norin'
import { noteGodo } from './godo'
import { noteConvertedCommander } from './wololo'
import { noteBlink } from './kitten'
import { noteWhiteCommander } from './wrynn'
import { noteScried } from './aminatou'
import { noteTableUnlock, type TableUnlockNote } from './tableUnlocks'
import { noteDiscardedHand } from './tinybones'
import { noteCoinFlip, noteD20Roll } from './manacrypt'
import { dropRing, maybeDrawRing, viewRingEvent } from './oneRing'

export type TablePrefs = { playmat: string, tapLeft: boolean, manualLands: boolean, sleeve?: TableSleeve }
export type ImportedCard = Pick<TableCard, 'name' | 'image' | 'backImage' | 'text' | 'typeLine' | 'tokens' | 'commander' | 'foil' | 'loyalty' | 'set' | 'colorIdentity' | 'manaCost' | 'power' | 'toughness' | 'rarity'> & { name: string }
// Where a card in the highlight zone was taken from, and how it lay there. Until the card lands
// somewhere it still counts as being there (log, statistics, commander tax), and H puts it back.
// index: its place in the library, counted from the top. Players never see any of it.
type CardBack = Pick<TableCard, 'zone' | 'controller' | 'x' | 'y' | 'tapped' | 'faceDown' | 'transformed' | 'counters' | 'pt'> & { index?: number }
export type LiveCard = TableCard & { name: string, back?: CardBack }
type Seat = Omit<TablePlayer, 'handCount' | 'libraryCount'> & {
  commanderName: string
  library: LiveCard[]
  searching: boolean
  kept: boolean
  bottomRemaining: number
}

// What became of the cards a player scried or surveilled, filled in as they move them.
type LookResult = {
  mode: 'scry' | 'surveil'
  count: number
  top: number
  bottom: number
  hand: number
  yard: LogPart[]
  other: Array<{ card: LogPart, dest: string }>
}
// Log entries keep what they need to fold later changes into themselves; players never see it.
// A card gone from the battlefield to a graveyard or exile, or a token gone anywhere: hidden, when
// it lay face down where nobody else could see it.
type GoneCard = { card: LogPart, token: boolean, creature: boolean }
// Log entries keep what they need to fold later changes into themselves; players never see it.
type LogRecord = TableLogEntry & { merge?: string, count?: number, look?: LookResult, gone?: GoneCard[] }

// How long one commander card has spent in each zone, in play time. Its clock is stopped
// (zone null) while its owner has conceded and once the game is over. since: the play time
// when it entered its zone.
type CommanderClock = { zone: PlayZone | null, since: number, ms: Partial<Record<PlayZone, number>> }
// Meta information kept for game statistics and saved with the result; players never see it.
export type TableStats = {
  // partial: tracking began after the game had started (a table saved before stats existed).
  partial?: boolean
  // Play time: the clock every duration is measured in. It runs only while someone at the
  // table is doing something, and stops once the game is over.
  playedMs: number
  // The latest action or cursor movement of a seated player.
  activeAt: number
  // The latest action anyone took, and when the game stopped running: one player left in it.
  lastActionAt?: number
  endedAt?: number
  // Cards each player drew, by player key; opening hands and mulligans do not count.
  drawn: Record<string, number>
  // By commander card id.
  commanders: Record<string, CommanderClock>
  // Turns, life, spells and more per player (server/utils/playTally). Older tables have none.
  tally?: TallyState
  // Unlocks players earned during this game, handed out once it is recorded (server/utils/tableUnlocks).
  unlocks?: TableUnlockNote[]
}

export type PlayTable = {
  id: string
  players: Seat[]
  cards: Map<string, LiveCard>
  turnIndex: number
  // The seat that took the first turn: a new round starts each time play passes it again.
  startIndex: number
  turnNumber: number
  updatedAt: number
  startedAt: number
  savedAt: number
  revision: number
  // The latest rolls and seat changes, oldest first. Older snapshots have none.
  events?: TableEvent[]
  // Whether the shared stack popup is open for everyone. Older snapshots have none: closed.
  stackOpen?: boolean
  // The game log, oldest first. Older snapshots have none.
  log?: LogRecord[]
  areas?: TableArea[]
  // Pencil lines on the battlefields. Older snapshots have none.
  lines?: TableLine[]
  // Creatures declared as attacking: card id → the player they attack. The attacker is the
  // card's controller. Cleared at every turn change.
  attacks?: Record<string, string>
  restartVote?: RestartVote
  finishVote?: FinishVote
  // Lives in memory only: a table restored from its snapshot has none.
  endStep?: EndStep & { endsAt: number }
  // Older snapshots have none: tracking starts with their next action, marked partial.
  stats?: TableStats
  // Hands shown to other players: `by` shows `to` the cards its hand held then, by id.
  reveals?: HandReveal[]
  // Hand cards marked by a player the hand was shown to: card id → that player's key.
  marks?: Record<string, string>
  // The turn timer's limit in minutes; none: the table plays without one.
  turnTimer?: number
  // When the current turn began, for the turn timer: the turn it belongs to, by player and number.
  turnClock?: { key: string, turn: number, at: number }
  // THE ONE RING (server/utils/oneRing): what became of it, for a few seconds. In memory only.
  ringEvent?: RingEvent & { at: number }
  // THERE IS NO COW LEVEL (server/utils/cowLevel): no unlock is noted or handed out at this table.
  noUnlocks?: true
  // The latest basic land searched into a hand, shown to everyone for a moment. In memory only.
  fetched?: FetchedBasic & { at: number }
}
type HandReveal = { by: string, to: string, cards: string[] }

const MAX_EVENTS = 12
const MAX_LOG = 150
// Repeated clicks on the same thing within this long read as one log line ("lost 3 life").
const MERGE_WINDOW = 20_000
const MAX_TOKENS = 150
// The most cards one batched move or tap may name.
export const MAX_BATCH = 80

// At the table player names always read in capitals. Only what is shown changes: the seats
// keep the stored name, which game records and profile links rely on.
const shown = (name: string) => name.toUpperCase()
const cardsWord = (count: number) => count === 1 ? 'a card' : `${count} cards`

// ── Log ─────────────────────────────────────────────────────────────────────

function addLog(table: PlayTable, by: Seat, parts: LogPart[], merge?: string) {
  const log = table.log ??= []
  // Lines by the player on turn are marked, so the log shows whose turn each one fell in.
  const active = table.players[table.turnIndex]?.key === by.key
  const entry: LogRecord = { id: randomUUID(), at: Date.now(), by: shown(by.name), parts, ...(active ? { active } : {}), ...(merge ? { merge } : {}) }
  log.push(entry)
  if (log.length > MAX_LOG) log.splice(0, log.length - MAX_LOG)
  return entry
}

// The latest log line, if it is the one this change folds into.
function mergeable(table: PlayTable, key: string) {
  const last = table.log?.at(-1)
  return last?.merge === key && Date.now() - last.at < MERGE_WINDOW ? last : undefined
}

// Counts repeats of one kind of move into a single line: "drew 3 cards".
function logCount(table: PlayTable, by: Seat, kind: string, render: (count: number) => string, step = 1) {
  const key = `${kind}:${by.key}`
  const entry = mergeable(table, key) ?? addLog(table, by, [], key)
  entry.count = (entry.count ?? 0) + step
  entry.at = Date.now()
  entry.parts = [render(entry.count)]
}

// A card as the log names it: a face-down card keeps its name out.
function namedInLog(card: Pick<LiveCard, 'name' | 'image' | 'backImage' | 'faceDown'>): LogPart {
  return card.faceDown ? 'a face-down card' : cardPart(card)
}

// A seat still in the game (not conceded).
function stillInGame(table: PlayTable, key: string) {
  return table.players.some(player => player.key === key && !player.conceded)
}

function cardPart(card: Pick<LiveCard, 'name' | 'image' | 'backImage'>): LogPart {
  return { card: card.name, ...(card.image ? { image: card.image } : {}), ...(card.backImage ? { backImage: card.backImage } : {}) }
}

function joinParts(groups: LogPart[][], separator = ', ') {
  return groups.flatMap((group, index) => index ? [separator, ...group] : group)
}

function renderLook(look: LookResult): LogPart[] {
  const results: LogPart[][] = []
  if (look.top) results.push([`${look.top} on top`])
  if (look.bottom) results.push([`${look.bottom} on the bottom`])
  if (look.hand) results.push([`${look.hand} into hand`])
  if (look.yard.length) results.push([...joinParts(look.yard.map(part => [part])), ' into the graveyard'])
  for (const { card, dest } of look.other) results.push([card, ` to ${dest}`])
  const head = `${look.mode === 'surveil' ? 'surveilled' : 'scried'} ${look.count}`
  return results.length ? [`${head}: `, ...joinParts(results)] : [head]
}

// The player's latest scry or surveil, which later moves out of the scry zone report back to.
function latestLook(table: PlayTable, by: Seat) {
  const log = table.log ?? []
  for (let index = log.length - 1; index >= Math.max(0, log.length - 40); index--) {
    if (log[index]!.merge === `look:${by.key}`) return log[index]
  }
  return undefined
}

// parts: the log line, when it names cards; the toast reads as its plain text.
function logEvent(table: PlayTable, by: Seat, text: string, parts: LogPart[] = [text]) {
  const events = table.events ??= []
  events.push({ id: randomUUID(), at: Date.now(), by: shown(by.name), text })
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS)
  return addLog(table, by, parts)
}

// Rolls, seating and the turn timer, set from the table settings: logged like any event, but
// marked so the log can set them apart from the game itself.
function logSetting(table: PlayTable, by: Seat, text: string) {
  logEvent(table, by, text).kind = 'table'
}

const BASIC_LANDS = new Set(['plains', 'island', 'swamp', 'mountain', 'forest', 'wastes'].flatMap(name => [name, `snow-covered ${name}`]))
function isLand(card: LiveCard) {
  return /\bLand\b/.test(card.typeLine ?? '') || BASIC_LANDS.has(card.name.toLowerCase())
}
// An instant or sorcery by its front face (an adventure's creature or an MDFC's land counts as a permanent).
function isSpellOnly(card: LiveCard) {
  return /\b(Instant|Sorcery)\b/.test(card.typeLine?.split(' // ')[0] ?? '')
}

function destination(table: PlayTable, actor: Seat, card: LiveCard, zone: PlayZone, bottom: boolean) {
  if (zone === 'library') return bottom ? 'the bottom of the library' : 'the top of the library'
  if (zone === 'battlefield') {
    const field = table.players.find(player => player.key === card.controller)
    return field && field.key !== actor.key ? `${shown(field.name)}'s battlefield` : 'the battlefield'
  }
  return ({ hand: 'hand', graveyard: 'the graveyard', exile: 'exile', command: 'the command zone', stack: 'the stack', look: 'the scry zone', highlight: 'the highlight zone' } as const)[zone]
}

// Only what the game log is for: draws, scry results, cards leaving the graveyard,
// discards, lands played, other cards from hand onto a battlefield (cast, or revealed if an instant
// or sorcery), library order, cards taken from the library and cards put into it.
function logMove(table: PlayTable, actor: Seat, card: LiveCard, from: PlayZone, zone: PlayZone, bottom: boolean, fromTop: boolean) {
  const dest = destination(table, actor, card, zone, bottom)
  const named = namedInLog(card)
  if (from === 'look') {
    const entry = latestLook(table, actor)
    if (!entry?.look || zone === 'look') return
    if (zone === 'library') entry.look[bottom ? 'bottom' : 'top']++
    else if (zone === 'hand') entry.look.hand++
    else if (zone === 'graveyard') entry.look.yard.push(cardPart(card))
    else entry.look.other.push({ card: named, dest })
    entry.parts = renderLook(entry.look)
    return
  }
  if (from === 'graveyard' && zone !== 'graveyard') {
    addLog(table, actor, ['moved ', cardPart(card), ` from the graveyard to ${dest}`])
    return
  }
  if (from === 'hand') {
    if (zone === 'graveyard') addLog(table, actor, ['put ', cardPart(card), ' from hand into the graveyard'])
    else if (zone === 'battlefield' && !card.faceDown && isLand(card)) addLog(table, actor, ['played the land ', cardPart(card)])
    else if (zone === 'battlefield') {
      // Onto someone else's battlefield: said where.
      const onto = dest === 'the battlefield' ? '' : ` onto ${dest}`
      if (card.faceDown) addLog(table, actor, [`put a face-down card from hand onto ${dest}`])
      // An instant or sorcery never stays on the battlefield: it was only shown.
      else if (isSpellOnly(card)) addLog(table, actor, ['revealed ', cardPart(card), ` from their hand${onto}`])
      else addLog(table, actor, ['cast ', cardPart(card), onto])
    }
    else if (zone === 'library') logCount(table, actor, `hand-library-${bottom}`, count => `put ${cardsWord(count)} from hand on ${bottom ? 'the bottom' : 'top'} of the library`)
    return
  }
  if (from === 'library') {
    if (zone === 'hand' && fromTop) return logCount(table, actor, 'draw', count => `drew ${cardsWord(count)}`)
    if (zone === 'hand') return logCount(table, actor, 'library-hand', count => `put ${cardsWord(count)} from the library into hand`)
    if (zone === 'library') return logCount(table, actor, `library-order-${bottom}`, count => `reordered the library: ${cardsWord(count)} to the ${bottom ? 'bottom' : 'top'}`)
    addLog(table, actor, ['moved ', named, ` from ${fromTop ? 'the top of the library' : 'the library'} to ${dest}`])
    return
  }
  // From the battlefield, exile, the stack or the command zone onto its owner's library.
  if (zone === 'library') {
    const owner = table.players.find(player => player.key === card.owner)
    const whose = !owner || owner.key === actor.key ? 'their' : `${shown(owner.name)}'s`
    const place = ({ battlefield: 'the battlefield', exile: 'exile', stack: 'the stack', command: 'the command zone', highlight: 'the highlight zone' } as Partial<Record<PlayZone, string>>)[from]
    addLog(table, actor, ['put ', named, `${place ? ` from ${place}` : ''} on ${bottom ? 'the bottom' : 'top'} of ${whose} library`])
  }
}

// A card held up in the highlight zone. Only one nobody else could see before is worth a line:
// from a hand, a library or the scry zone. Several in a row read as one line.
function logShown(table: PlayTable, actor: Seat, card: LiveCard, from: PlayZone, fromTop: boolean) {
  const place = from === 'hand' ? 'hand' : from === 'look' ? 'the scry zone' : from === 'library' ? `${fromTop ? 'the top of ' : ''}the library` : ''
  if (!place) return
  const key = `show:${from}:${fromTop}:${actor.key}`
  const entry = mergeable(table, key)
  if (!entry) {
    addLog(table, actor, ['showed ', cardPart(card), ` from ${place}`], key)
    return
  }
  entry.at = Date.now()
  entry.parts = [...entry.parts.slice(0, -1), ', ', cardPart(card), entry.parts.at(-1)!]
}

// Creatures from the battlefield into a graveyard or exile, and tokens gone anywhere (moved where
// they cannot live, or deleted: zone undefined). One alone is named; several in a row by the same
// player to the same place read as one line, "moved 3 creatures to the graveyard", whose names
// the log shows when it is opened out.
function logGone(table: PlayTable, actor: Seat, card: LiveCard, hidden: boolean, creature: boolean, zone?: PlayZone, bottom = false) {
  const gone: GoneCard = { card: hidden ? (card.token ? 'a face-down token' : 'a face-down card') : cardPart(card), token: Boolean(card.token), creature }
  const key = `gone:${zone ?? 'delete'}:${bottom}:${actor.key}`
  const entry = mergeable(table, key) ?? addLog(table, actor, [], key)
  const all = entry.gone = [...(entry.gone ?? []), gone]
  entry.at = Date.now()
  const to = zone ? ` to ${destination(table, actor, card, zone, bottom)}` : ''
  if (all.length === 1) {
    const what = !card.token || hidden ? [gone.card] : ['the token ', gone.card]
    entry.parts = [zone ? 'moved ' : 'removed ', ...what, ...(to ? [to] : [])]
    delete entry.details
    return
  }
  const noun = all.every(item => item.token) && !all.every(item => item.creature) ? 'tokens'
    : all.every(item => item.creature) ? 'creatures' : 'permanents'
  entry.parts = [`${zone ? 'moved' : 'removed'} ${all.length} ${noun}${to}`]
  entry.details = all.map(item => (item.token && typeof item.card !== 'string' ? [item.card, ' (token)'] : [item.card]))
}

function logLife(table: PlayTable, actor: Seat, player: Seat, delta: number, ping?: 'all' | 'opponents') {
  // A ping keeps to lines of its own button, so the line can show its icon.
  const key = `life:${actor.key}:${player.key}${ping ? `:${ping}` : ''}`
  const entry = mergeable(table, key)
  const total = (entry?.count ?? 0) + delta
  if (entry && !total) {
    table.log!.pop()
    return
  }
  const line = entry ?? addLog(table, actor, [], key)
  line.count = total
  line.at = Date.now()
  if (ping) line.ping = ping
  const signed = `${total > 0 ? '+' : '−'}${Math.abs(total)}`
  line.parts = [actor.key === player.key
    ? `${total > 0 ? 'gained' : 'lost'} ${Math.abs(total)} life (now ${player.life})`
    : `changed ${shown(player.name)}'s life by ${signed} (now ${player.life})`]
}

function logDamage(table: PlayTable, actor: Seat, player: Seat, commander: { id: string, name: string, image?: string }, delta: number, total: number) {
  const key = `damage:${actor.key}:${player.key}:${commander.id}`
  const entry = mergeable(table, key)
  const sum = (entry?.count ?? 0) + delta
  if (entry && !sum) {
    table.log!.pop()
    return
  }
  const line = entry ?? addLog(table, actor, [], key)
  line.count = sum
  line.at = Date.now()
  line.parts = [
    `${shown(player.name)} ${sum > 0 ? 'took' : 'healed'} ${Math.abs(sum)} commander damage from `,
    cardPart({ name: commander.name, image: commander.image }),
    ` (${total} total, ${player.life} life)`,
  ]
}

// ── Stats ───────────────────────────────────────────────────────────────────

// Play time pauses once nobody at the table has done anything for this long.
const IDLE_AFTER = 60_000

function freshStats(now: number, partial = false): TableStats {
  return { ...(partial ? { partial } : {}), playedMs: 0, activeAt: now, drawn: {}, commanders: {} }
}

// Someone at the table did something: the time since the last activity is play time, up to
// IDLE_AFTER. Called for every action and every cursor movement of a seated player.
export function notePlayActivity(table: PlayTable, now = Date.now()) {
  const stats = table.stats ??= freshStats(now, true)
  if (stats.endedAt === undefined) {
    stats.playedMs = (stats.playedMs ?? 0) + Math.min(IDLE_AFTER, Math.max(0, now - (stats.activeAt ?? now)))
  }
  stats.activeAt = now
}

function commanderCards(table: PlayTable) {
  return [...table.cards.values(), ...table.players.flatMap(player => player.library)].filter(card => card.commander)
}

// Called after every change to the table: credits each commander's play time to the zone it
// sat in until now, then starts counting the zone it is in now.
function trackStats(table: PlayTable, now = Date.now()) {
  notePlayActivity(table, now)
  const stats = table.stats!
  stats.lastActionAt = now
  const running = isPlayTableRunning(table)
  if (running) delete stats.endedAt
  else stats.endedAt ??= now
  for (const card of commanderCards(table)) {
    const owner = table.players.find(player => player.key === card.owner)
    // Held up in the highlight zone, it still counts as where it was taken from.
    const zone = running && owner && !owner.conceded ? (card.zone === 'highlight' ? card.back?.zone ?? card.zone : card.zone) : null
    const clock = stats.commanders[card.id] ??= { zone, since: stats.playedMs, ms: {} }
    if (clock.zone) clock.ms[clock.zone] = (clock.ms[clock.zone] ?? 0) + Math.max(0, stats.playedMs - clock.since)
    if (clock.zone === 'battlefield' && zone && zone !== 'battlefield') tallyCommanderRemoval(table, card.owner)
    if (zone === 'battlefield' && clock.zone !== 'battlefield') tallyCommanderEntry(table, card.owner)
    clock.zone = zone
    clock.since = stats.playedMs
  }
  tallyChanges(table, running)
}

function countDraw(table: PlayTable, seat: Seat) {
  const stats = table.stats ??= freshStats(Date.now(), true)
  // Cards drawn once the game is over do not count.
  if (stats.endedAt === undefined) stats.drawn[seat.key] = (stats.drawn[seat.key] ?? 0) + 1
}

export type CommanderGameStats = {
  name: string
  // Milliseconds in each zone; null when tracking began after the game had started.
  zoneMs: Record<PlayZone, number> | null
  // Commander damage on each player's counters at the end, by player key.
  damageTo: Array<{ key: string, amount: number }>
  damageDealt: number
  // Times it was cast, as its commander tax counter stood at the end.
  casts: number
}
export type PlayerGameStats = {
  cardsDrawn: number | null
  graveyardSize: number
  // 1 for the player who took the first turn, then on around the table; null if unknown.
  turnOrder: number | null
  commanders: CommanderGameStats[]
} & Partial<PlayerTally> & { mulligans?: number }

// The game's statistics as they stand at the end. The game ends when one player was left in
// it, or otherwise with the last action anyone took. Reads the table without changing it.
export function finalPlayStats(table: PlayTable, now = Date.now()) {
  const stats = table.stats
  const partial = !stats || Boolean(stats.partial)
  const endedAt = Math.max(table.startedAt, stats?.endedAt ?? stats?.lastActionAt ?? now)
  const cards = commanderCards(table)
  // The first player as it stands at the end: a roll for the starting player or a seat shuffle
  // moves startIndex with them, and a restart picks a new one.
  const count = table.players.length
  const start = Number.isInteger(table.startIndex) && table.startIndex >= 0 && table.startIndex < count ? table.startIndex : null
  const players = new Map<string, PlayerGameStats>(table.players.map((seat, index) => [seat.key, {
    cardsDrawn: partial ? null : stats!.drawn[seat.key] ?? 0,
    turnOrder: start === null ? null : ((index - start + count) % count) + 1,
    graveyardSize: [...table.cards.values()].filter(card => card.owner === seat.key && card.zone === 'graveyard').length,
    commanders: seat.commanders.map((commander) => {
      const card = cards.find(entry => entry.owner === seat.key && entry.name === commander.name)
      const clock = card && stats?.commanders[card.id]
      let zoneMs: Record<PlayZone, number> | null = null
      if (!partial) {
        zoneMs = Object.fromEntries(Object.keys(PLAY_ZONES).map(zone => [zone, 0])) as Record<PlayZone, number>
        for (const [zone, ms] of Object.entries(clock?.ms ?? {})) zoneMs[zone as PlayZone] = Math.round(ms)
        if (clock?.zone) zoneMs[clock.zone] += Math.max(0, Math.round(stats!.playedMs - clock.since))
      }
      const damageTo = table.players.flatMap(player => (player.damage[commander.id] ?? 0) > 0
        ? [{ key: player.key, amount: player.damage[commander.id]! }]
        : [])
      return {
        name: commander.name, zoneMs, damageTo, damageDealt: damageTo.reduce((sum, entry) => sum + entry.amount, 0),
        casts: card?.casts ?? 0,
      }
    }),
    ...finalTally(table, seat.key),
  }]))
  return {
    game: {
      startedAt: new Date(table.startedAt), endedAt: new Date(endedAt),
      // Play time; unknown when tracking began after the game had started.
      durationMs: partial ? null : Math.round(stats!.playedMs),
      turns: table.turnNumber,
    },
    players,
  }
}

// ── Table ───────────────────────────────────────────────────────────────────

// Each seated player's saved table preferences, by player key; a missing key clears them.
export function applyTablePrefs(table: PlayTable, prefs: Map<string, TablePrefs>) {
  let changed = false
  for (const seat of table.players) {
    const playmat = prefs.get(seat.key)?.playmat || undefined
    const tapLeft = prefs.get(seat.key)?.tapLeft || undefined
    const manualLands = prefs.get(seat.key)?.manualLands || undefined
    const sleeve = prefs.get(seat.key)?.sleeve
    const sameSleeve = seat.sleeve?.image === sleeve?.image && seat.sleeve?.border === sleeve?.border
    if (seat.playmat !== playmat || seat.tapLeft !== tapLeft || seat.manualLands !== manualLands || !sameSleeve) {
      seat.playmat = playmat
      seat.tapLeft = tapLeft
      seat.manualLands = manualLands
      seat.sleeve = sleeve
      changed = true
    }
  }
  return changed
}

function makeCard(owner: string, card: ImportedCard, zone: PlayZone): LiveCard {
  return { ...card, id: randomUUID(), owner, controller: owner, zone, tapped: false, faceDown: false, transformed: false }
}

/** A card put straight onto `owner`'s battlefield at x/y (THERE IS NO COW LEVEL, server/utils/cowLevel). */
export function addBattlefieldCard(table: PlayTable, owner: string, card: ImportedCard, x: number, y: number) {
  const made = makeCard(owner, card, 'battlefield')
  made.x = Math.min(FIELD_MAX_X, Math.max(0, x))
  made.y = Math.min(FIELD_MAX_Y, Math.max(0, y))
  table.cards.set(made.id, made)
  return made
}

// A planeswalker, card or token, enters the battlefield with its printed loyalty in loyalty counters.
// A printed 0 (the Jace token, which the card making it puts counters on) still shows the loyalty
// shield, at 0, ready to count up; an X loyalty is left to the player.
function enterWithLoyalty(card: LiveCard) {
  const loyalty = Number.parseInt(card.loyalty ?? '', 10)
  if (card.zone === 'battlefield' && !card.faceDown && !card.transformed && loyalty >= 0
    && /\bPlaneswalker\b/.test(card.typeLine?.split(' // ')[0] ?? '')) {
    card.counters = [{ name: 'Loyalty', value: Math.min(999, loyalty) }]
  }
}

function shuffle(cards: LiveCard[]) {
  for (let index = cards.length - 1; index > 0; index--) {
    const other = randomInt(index + 1)
    ;[cards[index], cards[other]] = [cards[other]!, cards[index]!]
  }
}

function shuffleLibrary(seat: Seat) {
  shuffle(seat.library)
  seat.shuffles = ((seat.shuffles ?? 0) + 1) % 1_000_000
}

// The basic lands in a library by name, in the usual colour order, snow-covered ones after.
const BASIC_ORDER = ['plains', 'island', 'swamp', 'mountain', 'forest', 'wastes']
function basicsIn(library: LiveCard[]) {
  const found = new Map<string, { name: string, count: number, image?: string }>()
  for (const card of library) {
    if (!isBasicLandCard(card)) continue
    const key = card.name.toLowerCase()
    const entry = found.get(key)
    if (entry) {
      entry.count++
      entry.image ??= card.image
    } else found.set(key, { name: card.name, count: 1, ...(card.image ? { image: card.image } : {}) })
  }
  const rank = (key: string) => {
    const index = BASIC_ORDER.indexOf(key.replace(/^snow-covered /, ''))
    return (index < 0 ? BASIC_ORDER.length : index) + (key.startsWith('snow-covered ') ? 10 : 0)
  }
  return [...found].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b)).map(([, entry]) => entry)
}

function draw(table: PlayTable, seat: Seat, count: number, zone: PlayZone = 'hand') {
  const drawn = seat.library.splice(0, count)
  for (const card of drawn) {
    card.zone = zone
    table.cards.set(card.id, card)
  }
  return drawn
}

export function createPlayTable(decks: Array<{ key: string, name: string, commanderName?: string, cards: ImportedCard[] }>): PlayTable {
  const first = randomInt(decks.length)
  const now = Date.now()
  const table: PlayTable = {
    id: randomUUID(), players: [], cards: new Map(), turnIndex: first, startIndex: first,
    turnNumber: 1, updatedAt: now, startedAt: now, savedAt: now, revision: 0,
  }
  for (const deck of decks) {
    const seat: Seat = {
      key: deck.key, name: deck.name, life: 40, damage: {}, commanders: [], library: [],
      commanderName: deck.commanderName ?? deck.cards.filter(card => card.commander).map(card => card.name).join(' / '),
      mulligans: 0, searching: false, kept: false, bottomRemaining: 0, conceded: false,
    }
    table.players.push(seat)
    for (const entry of deck.cards) {
      const card = makeCard(seat.key, entry, entry.commander ? 'command' : 'library')
      if (entry.commander) {
        seat.commanders.push({ id: randomUUID(), name: entry.name, image: entry.image })
        table.cards.set(card.id, card)
      } else {
        seat.library.push(card)
      }
    }
    shuffleLibrary(seat)
    draw(table, seat, 7)
  }
  table.stats = freshStats(now)
  trackStats(table, now)
  return table
}

// Back to the start with the same decks and seats: tokens are gone, every card returns to its
// owner's library or command zone untouched, life and damage reset, a random player goes first
// and everyone draws a fresh opening hand to keep or mulligan.
function restartPlayTable(table: PlayTable, by: Seat) {
  const cards = [...table.cards.values()]
  table.cards = new Map()
  for (const seat of table.players) {
    const own = [...seat.library, ...cards.filter(card => card.owner === seat.key && !card.token && !card.ring)]
    seat.library = []
    for (const card of own) {
      const fresh: LiveCard = {
        ...card, controller: seat.key, zone: card.commander ? 'command' : 'library',
        tapped: false, faceDown: false, transformed: false,
      }
      for (const key of ['x', 'y', 'note', 'counters', 'casts', 'pt', 'back', 'mana'] as const) delete fresh[key]
      if (card.commander) table.cards.set(fresh.id, fresh)
      else seat.library.push(fresh)
    }
    Object.assign(seat, { life: 40, damage: {}, mulligans: 0, searching: false, kept: false, bottomRemaining: 0, conceded: false, extraMana: undefined })
    shuffleLibrary(seat)
    draw(table, seat, 7)
  }
  table.turnIndex = table.startIndex = randomInt(table.players.length)
  table.turnNumber = 1
  table.stackOpen = false
  table.areas = []
  table.lines = []
  endRound(table)
  table.restartVote = undefined
  table.endStep = undefined
  // A new game starts a new log.
  table.log = []
  table.startedAt = Date.now()
  // And new statistics: nothing from the abandoned game counts.
  table.stats = freshStats(table.startedAt)
  trackStats(table, table.startedAt)
  logEvent(table, by, `restarted the game: ${shown(table.players[table.turnIndex]!.name)} goes first`)
}

// A restart goes through once every player still at the table agreed. Players who
// left the table or conceded since it was asked no longer need to.
export function settleRestartVote(table: PlayTable, online: Set<string>) {
  const vote = table.restartVote
  if (!vote) return false
  vote.required = vote.required.filter(key => vote.accepted.includes(key) ||
    (online.has(key) && !table.players.find(player => player.key === key)?.conceded))
  if (!vote.required.every(key => vote.accepted.includes(key))) return false
  const by = table.players.find(player => player.key === vote.by) ?? table.players[0]!
  restartPlayTable(table, by)
  return true
}

// Asking to finish puts the result to the table: every seated player who has it open,
// conceded or not, confirms it. With nobody else there it stands at once. An admin
// watching without a seat records it directly: nobody has to confirm. The asker may add a
// comment, signed with byName.
export function proposeFinish(
  table: PlayTable, byKey: string, placements: PlayPlacement[], online: Set<string>, byName = '', comment?: unknown,
) {
  if (table.finishVote || table.restartVote) return false
  const seat = table.players.find(player => player.key === byKey)
  const required = seat ? table.players.filter(player => player.key === byKey || online.has(player.key)).map(player => player.key) : []
  table.finishVote = { by: byKey, required, accepted: seat ? [byKey] : [], placements, comments: [] }
  addFinishComment(table.finishVote, byName, comment)
  if (seat && required.length > 1) logEvent(table, seat, 'asked to finish the game')
  return true
}

function addFinishComment(vote: FinishVote, name: string, comment: unknown) {
  const text = normalizeGameComment(comment)
  const author = formatPlayerName(name)
  if (text && author) vote.comments = [...vote.comments ?? [], { author, text }]
}

// Declining, or withdrawing your own request, drops the result; the game goes on. Whoever
// confirms may add a comment of their own.
export function voteFinish(table: PlayTable, key: string, accept: unknown, comment?: unknown) {
  const vote = table.finishVote
  const seat = table.players.find(player => player.key === key)
  if (!vote || !seat || !vote.required.includes(key) || typeof accept !== 'boolean') return false
  if (!accept) {
    table.finishVote = undefined
    logEvent(table, seat, vote.by === key ? 'withdrew the result' : 'rejected the result')
    return true
  }
  if (!vote.accepted.includes(key)) {
    vote.accepted.push(key)
    addFinishComment(vote, seat.name, comment)
  }
  return true
}

// The placements to record once every player still at the table confirmed them. Players
// who left the table since the result was proposed are skipped.
export function settleFinishVote(table: PlayTable, online: Set<string>): PlayPlacement[] | undefined {
  const vote = table.finishVote
  if (!vote) return undefined
  vote.required = vote.required.filter(key => vote.accepted.includes(key) || online.has(key))
  return vote.required.every(key => vote.accepted.includes(key)) ? vote.placements : undefined
}

// ── Hands shown to other players ────────────────────────────────────────────

function inHandOf(table: PlayTable, id: string, owner: string) {
  const card = table.cards.get(id)
  return card?.zone === 'hand' && card.owner === owner ? card : undefined
}

// Marks and shown hands last until the round is over.
function endRound(table: PlayTable) {
  table.reveals = []
  table.marks = {}
}

// After every change: a card that left the hand loses its mark and drops out of what was
// shown, and a shown hand ends once none of its cards are left or either player conceded.
function tidyReveals(table: PlayTable) {
  for (const id of Object.keys(table.marks ?? {})) {
    if (table.cards.get(id)?.zone !== 'hand') delete table.marks![id]
  }
  if (!table.reveals?.length) return
  table.reveals = table.reveals.flatMap((reveal) => {
    const cards = reveal.cards.filter(id => inHandOf(table, id, reveal.by))
    return cards.length && stillInGame(table, reveal.by) && stillInGame(table, reveal.to) ? [{ ...reveal, cards }] : []
  })
}

// Anyone without a seat is a spectator: they see only public cards, never a hand,
// the scry zone, a library or the face of a face-down card.
export function viewPlayTable(
  table: PlayTable, viewer: string,
  audience: { online: Set<string>, spectators: number } = { online: new Set(), spectators: 0 },
): TableView {
  const seat = table.players.find(player => player.key === viewer)
  const cards = [...table.cards.values()]
  // Only a seated player is ever shown a hand.
  const reveals = seat ? table.reveals ?? [] : []
  const revealed = reveals.filter(reveal => reveal.to === viewer).map(reveal => ({
    by: reveal.by,
    cards: reveal.cards.flatMap(id => inHandOf(table, id, reveal.by) ?? []),
  }))
  const shownTo = reveals.filter(reveal => reveal.by === viewer).map(reveal => reveal.to)
  // The marks on your own hand, and on the hands shown to you.
  const marks = Object.fromEntries(Object.entries(seat ? table.marks ?? {} : {}).filter(([id]) =>
    inHandOf(table, id, viewer) || revealed.some(reveal => reveal.cards.some(card => card.id === id))))
  return {
    you: seat ? viewer : '',
    spectator: !seat,
    spectators: audience.spectators,
    turn: table.players[table.turnIndex]!.key,
    turnNumber: table.turnNumber,
    savedAt: table.savedAt,
    bottomRemaining: seat?.bottomRemaining ?? 0,
    kept: seat?.kept ?? true,
    players: table.players.map(player => ({
      key: player.key, name: shown(player.name), life: player.life, damage: player.damage,
      commanders: player.commanders, commanderName: commanderIdentityName(player.commanderName),
      mulligans: player.mulligans, conceded: player.conceded,
      online: audience.online.has(player.key),
      playmat: player.playmat,
      tapLeft: player.tapLeft,
      manualLands: player.manualLands,
      sleeve: player.sleeve,
      lifeLocked: player.lifeLocked,
      extraMana: player.extraMana,
      shuffles: player.shuffles ?? 0,
      libraryCount: player.library.length,
      handCount: cards.filter(card => card.owner === player.key && card.zone === 'hand').length,
    })),
    cards: cards.flatMap<TableCard>((card) => {
      if ((card.zone === 'hand' || card.zone === 'look') && (!seat || card.owner !== viewer)) return []
      if (!card.faceDown || (seat && canHandle(card, viewer))) {
        if (!card.back) return [card]
        const { back: _, ...shownCard } = card
        return [shownCard]
      }
      const { id, owner, controller, zone, tapped, faceDown, x, y, counters, pt, fblthp } = card
      return [{ id, owner, controller, zone, tapped, faceDown, transformed: false, x, y, counters, pt, ...(fblthp ? { fblthp } : {}) }]
    }),
    // Events logged before names were capitalized still show their actor in capitals.
    events: (table.events ?? []).map(event => ({ ...event, by: shown(event.by) })),
    log: (table.log ?? []).map(({ id, at, by, parts, kind, turn, active, ping, details }) => ({
      id, at, by, parts, ...(kind ? { kind } : {}), ...(turn ? { turn } : {}), ...(active ? { active } : {}), ...(ping ? { ping } : {}),
      ...(details?.length ? { details } : {}),
    })),
    areas: table.areas ?? [],
    lines: table.lines ?? [],
    ...(table.attacks && Object.keys(table.attacks).length ? { attacks: { ...table.attacks } } : {}),
    ...(viewRingEvent(table) ? { ringEvent: viewRingEvent(table) } : {}),
    ...(viewFetched(table) ? { fetched: viewFetched(table) } : {}),
    ...(table.restartVote ? { restartVote: table.restartVote } : {}),
    ...(table.finishVote ? { finishVote: table.finishVote } : {}),
    ...(table.endStep ? { endStep: viewEndStep(table.endStep) } : {}),
    stackOpen: Boolean(table.stackOpen),
    ...(seat?.searching ? { library: [...seat.library] } : {}),
    ...(seat ? { basics: basicsIn(seat.library) } : {}),
    ...(revealed.length ? { revealed } : {}),
    ...(shownTo.length ? { shownTo } : {}),
    ...(Object.keys(marks).length ? { marks } : {}),
    ...(table.turnTimer && table.turnClock ? { turnTimer: { minutes: table.turnTimer, elapsedMs: Math.max(0, Date.now() - table.turnClock.at) } } : {}),
    ...(table.turnClock ? { turnElapsedMs: Math.max(0, Date.now() - table.turnClock.at) } : {}),
  }
}

// A fetched basic stays in the view a little while, long enough to reach everyone with the move.
const FETCHED_SHOWN_MS = 10_000
function viewFetched(table: PlayTable, now = Date.now()): FetchedBasic | undefined {
  const fetched = table.fetched
  if (!fetched || now - fetched.at >= FETCHED_SHOWN_MS) return undefined
  const { at: _at, ...view } = fetched
  return view
}

// ── Turn clock ──────────────────────────────────────────────────────────────

// Starts the clock whenever the turn has moved on: passed, conceded away, rolled for, restarted.
// Called before the table is shown, so every way the turn changes is caught in one place.
export function syncTurnClock(table: PlayTable, now = Date.now()) {
  const key = table.players[table.turnIndex]?.key
  if (!key) return
  const clock = table.turnClock
  if (clock?.key !== key || clock.turn !== table.turnNumber) table.turnClock = { key, turn: table.turnNumber, at: now }
}

// The current turn counts again from now: the table was empty, or the timer was just turned on.
export function restartTurnClock(table: PlayTable, now = Date.now()) {
  table.turnClock = undefined
  syncTurnClock(table, now)
}

// A game is still running while at least two players are in it.
export function isPlayTableRunning(table: PlayTable) {
  return table.players.filter(player => !player.conceded).length >= 2
}

export function summarizePlayTable(table: PlayTable, audience: { online: Set<string>, spectators: number }): LiveTable {
  return {
    id: table.id,
    turnNumber: table.turnNumber,
    turn: shown(table.players[table.turnIndex]!.name),
    savedAt: table.savedAt,
    spectators: audience.spectators,
    players: table.players.map(player => ({
      key: player.key, name: shown(player.name), conceded: player.conceded,
      commander: player.commanders.map(commander => commander.name).join(' / '),
      online: audience.online.has(player.key),
    })),
  }
}

function validDelta(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value !== 0 && Math.abs(value) <= 100
}

// How far a battlefield card's top-left corner may go, in percent of the play area. The
// client stops each card exactly at the area's right and bottom edges (a card's size there
// depends on the area's shape); these only keep a card from being placed out of sight.
const FIELD_MAX_X = 98
const FIELD_MAX_Y = 97

// A percentage within 0–max, or undefined for anything that is not a finite number.
function percent(value: unknown, max: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : undefined
}

// Whether a card's face is something this player may see.
function visibleTo(card: LiveCard, key: string) {
  if (card.zone === 'hand' || card.zone === 'look') return card.owner === key
  return !card.faceDown || canHandle(card, key)
}

function tokenCount(table: PlayTable, seat: Seat) {
  return [...table.cards.values()].filter(card => card.owner === seat.key && card.token).length
}

// A new token or copy placed where another card already lies slides down and right a little,
// so making several in a row fans them out instead of stacking them exactly.
function placeNew(table: PlayTable, seat: Seat, card: LiveCard, x: number | undefined, y: number | undefined) {
  if (x === undefined || y === undefined) return
  const taken = [...table.cards.values()].filter(other => other.zone === 'battlefield' && other.controller === seat.key && other.x !== undefined)
  for (let step = 0; step < 12 && taken.some(other => Math.abs(other.x! - x!) < 1.5 && Math.abs((other.y ?? 0) - y!) < 1.5); step++) {
    x = Math.min(FIELD_MAX_X, x + 2.5)
    y = Math.min(FIELD_MAX_Y, y + 2.5)
  }
  card.x = x
  card.y = y
}

// quiet: the caller writes its own log line.
function moveCard(table: PlayTable, actor: Seat, card: LiveCard, action: Record<string, unknown>, fromTop = false, quiet = false) {
  if (typeof action.zone !== 'string' || !Object.hasOwn(PLAY_ZONES, action.zone)) return false
  const zone = action.zone as PlayZone
  if (zone === 'command' && !card.commander) return false
  // An entry put on the stack by name has no card to hold up.
  if (zone === 'highlight' && card.ability) return false
  if (actor.bottomRemaining && (card.zone !== 'hand' || zone !== 'library' || action.bottom !== true)) return false
  if (zone === card.zone && zone !== 'battlefield' && zone !== 'library') return true
  // THE ONE RING (server/utils/oneRing): out of the hand in time, it burns; never lands anywhere.
  if (card.ring && dropRing(table, card, zone)) return true
  // A card in the highlight zone is only held up for the table to see: for everything kept track
  // of below it moves from where it was taken, as it lay there.
  const shownFrom = card.zone === 'highlight' ? card.back : undefined
  const from = shownFrom?.zone ?? card.zone
  // As it was before the move (CAST AWAY, server/utils/castAway; THE DARK WANDERER, server/utils/wanderer).
  const before = { from, controller: (shownFrom ?? card).controller, faceDown: (shownFrom ?? card).faceDown, x: (shownFrom ?? card).x, y: (shownFrom ?? card).y }
  // Read before the move changes it (SKULLCLAMP, server/utils/tallyUnlocks).
  const creatureToken = isCreatureToken(shownFrom ? { ...card, zone: from } : card)
  // A creature as it lay on the battlefield, face down counting as one (the log, below).
  const creature = from === 'battlefield' && isCreature(shownFrom ? { ...card, ...shownFrom } : card)
  const owner = table.players.find(player => player.key === card.owner)!
  const field = table.players.find(player => player.key === action.controller && !player.conceded)
  if (zone === 'battlefield' && action.controller !== undefined && !field) return false
  const staysOnField = zone === 'battlefield' && card.zone === 'battlefield'
  // Held up, or taken back to the pile it was held up from: nothing happened to it that counts.
  const inert = zone === 'highlight' || Boolean(shownFrom && zone === from && zone !== 'battlefield' && zone !== 'library')
  const castsBefore = card.casts ?? 0
  // Casting a commander from the command zone raises its tax by 2 the next time.
  if (card.commander && from === 'command' && (zone === 'stack' || zone === 'battlefield')) {
    card.casts = Math.min(99, (card.casts ?? 0) + 1)
  }
  // Into the highlight zone: where it was and how it lay there, for putting it back.
  if (zone === 'highlight') {
    const index = card.zone === 'library' ? owner.library.findIndex(entry => entry.id === card.id) : -1
    card.back = {
      zone: card.zone, controller: card.controller, x: card.x, y: card.y, tapped: card.tapped, faceDown: card.faceDown,
      transformed: card.transformed, counters: card.counters, pt: card.pt, ...(index >= 0 ? { index } : {}),
    }
  } else {
    delete card.back
  }
  if (card.zone === 'library') owner.library = owner.library.filter(entry => entry.id !== card.id)
  // Reinsert cards to put newly cast spells at the end of the shared stack.
  if (!staysOnField) table.cards.delete(card.id)
  if (actor.bottomRemaining) actor.bottomRemaining--
  if (zone === 'highlight') {
    // Held up as it is: the face it shows, its counters and its note; only upright. A face-down
    // card stays face down until its player flips it.
    card.tapped = false
    delete card.mana
    card.fblthp = undefined
  } else if (!staysOnField) {
    card.tapped = false
    delete card.mana
    // A card held up face down stays face down where it can lie face down.
    card.faceDown = (action.faceDown === true || Boolean(shownFrom && card.faceDown)) && ['battlefield', 'exile', 'stack'].includes(zone)
    card.transformed = false
    card.counters = undefined
    card.pt = undefined
    card.fblthp = undefined
    // In the graveyard or exile a card starts over: no note from its time in play.
    if (zone === 'graveyard' || zone === 'exile') card.note = undefined
  }
  // A card on the battlefield sits on the battlefield it was dropped on; its owner can still move it.
  // On the stack and in the highlight zone it is with whoever put it there.
  card.controller = zone === 'battlefield' ? field?.key ?? actor.key : zone === 'stack' || zone === 'highlight' ? actor.key : owner.key
  card.zone = zone
  if (!inert) {
    // A commander cast for 8 tax or more that reaches the battlefield may unlock rick (server/utils/rick).
    noteCommanderMove({ table, card, from, to: zone, castsBefore, owner })
    // A creature from your own graveyard onto the battlefield counts towards LILIANA VESS (server/utils/liliana).
    noteReanimation(table, actor, card, from, zone)
    // A red instant or sorcery cast from hand that reaches the graveyard counts towards CHANDRA NALAAR (server/utils/chandra).
    noteSpellMove(table, card, from, zone)
    // Your own commander into exile, by your own hand, may unlock KARN (server/utils/karn).
    noteCommanderExile(table, actor, card, from, zone)
    // Your own commander out of the command zone onto the battlefield and back within 10 s: NORIN THE WARY (server/utils/norin).
    noteCommanderRoundTrip(table, actor, card, from, zone)
    // Your own mono-white commander played from the command zone: ANDUIN WRYNN (server/utils/wrynn).
    noteWhiteCommander(table, actor, card, from, zone)
    // One card from the battlefield into exile and back, the third time: DISPLACER KITTEN (server/utils/kitten).
    noteBlink(table, actor, card, from, zone)
    // Instants and sorceries put onto the stack, 15 different ones: NARSET, ENLIGHTENED MASTER (server/utils/narset).
    noteStackSpell(table, actor, card, from, zone)
    // A creature, an artifact, an enchantment and a land back from your own graveyard: NOTHING GOES TO WASTE (server/utils/muldrotha).
    noteGraveReturn(table, actor, card, from, zone)
    // Your own commander cast from the command zone for the sixth time: THIS ISN'T EVEN MY FINAL FORM (server/utils/goku).
    noteFinalForm(table, actor, card, from, zone, castsBefore)
    // Counted for THE IMMORTAL, saved with the game (server/utils/gameUnlocks).
    if (zone === 'command' && from !== 'command' && card.commander && !card.token) tallyCommanderReturn(table, card.owner)
    // Counted for LORD OF TERROR, saved with the game (server/utils/gameUnlocks).
    if (zone === 'graveyard' && from !== 'graveyard') tallyGraveyardCard(table, card)
    // A rare or mythic onto the stack or the battlefield: NO SECRET INGREDIENT, saved with the game (server/utils/gameUnlocks).
    if ((zone === 'stack' || zone === 'battlefield') && from !== zone) tallyRarePlayed(table, card)
    // One of your own basic Islands from your battlefield into your graveyard: CAST AWAY (server/utils/castAway).
    noteIslandDiscarded(table, actor, card, before, zone)
    if (zone === 'look' && from !== 'look') {
      const owner = table.players.find(player => player.key === card.owner)
      if (owner) noteScried(table, owner, [card.id])
    }
  }
  if (!staysOnField) enterWithLoyalty(card)
  // A land that always enters tapped comes in tapped, with no mana beside the portrait: it was
  // not tapped for mana. Not one held up and put back, which lies as it did before.
  if (zone === 'battlefield' && !staysOnField && shownFrom?.zone !== 'battlefield' && entersTapped(card)) card.tapped = true
  // Back on a battlefield from being held up: tapped and turned as it was, with its counters.
  if (shownFrom?.zone === 'battlefield' && zone === 'battlefield') {
    card.tapped = shownFrom.tapped
    card.transformed = shownFrom.transformed
    card.counters = shownFrom.counters
    card.pt = shownFrom.pt
  }
  card.x = zone === 'battlefield' ? percent(action.x, FIELD_MAX_X) : undefined
  card.y = zone === 'battlefield' ? percent(action.y, FIELD_MAX_Y) : undefined
  // Dragged across your own battlefield: counted for THE DARK WANDERER (server/utils/wanderer).
  noteFieldDrag(table, actor, card, before)
  // A token lives on the battlefield or the stack (a copied spell); anywhere else it is gone.
  // An entry put on the stack by name lives only on the stack.
  // It can be held up in the highlight zone like any card.
  if (card.token && (card.ability ? zone !== 'stack' : zone !== 'battlefield' && zone !== 'stack' && zone !== 'highlight')) {
    // A creature token gone from the battlefield: counted for SKULLCLAMP (server/utils/tallyUnlocks).
    if (creatureToken) tallyTokenDeleted(table, actor.key)
    if (card.ability) addLog(table, actor, ['took ', cardPart(card), ' off the stack'])
    else if (!quiet) logGone(table, actor, card, Boolean(before.faceDown), creature, zone, action.bottom === true)
    return true
  }
  if (zone === 'library') {
    if (action.bottom === true) owner.library.push(card)
    else owner.library.unshift(card)
  } else {
    table.cards.set(card.id, card)
  }
  if (!quiet && zone === 'highlight') logShown(table, actor, card, from, fromTop)
  // A creature dies or is exiled: the log says so; in exile it may lie face down, nameless.
  else if (!quiet && creature && (zone === 'graveyard' || zone === 'exile')) logGone(table, actor, card, Boolean(card.faceDown), true, zone)
  // Put into a library from the highlight zone: said so, with its name, which everyone has seen.
  else if (!quiet) logMove(table, actor, card, shownFrom && zone === 'library' ? 'highlight' : from, zone, action.bottom === true, fromTop)
  // Taking the top card of your library into your hand is a draw, as in the log.
  if (from === 'library' && zone === 'hand' && fromTop) countDraw(table, actor)
  return true
}

// H on a card in the highlight zone: back to where it was taken from, as it lay there. A card
// from a library goes back to its place counted from the top.
function putBack(table: PlayTable, actor: Seat, card: LiveCard) {
  const back = card.back
  if (card.zone !== 'highlight' || !back) return false
  if (back.zone === 'library') {
    if (!moveCard(table, actor, card, { zone: 'library' }, false, true)) return false
    const library = table.players.find(player => player.key === card.owner)!.library
    const index = Math.min(back.index ?? 0, library.length - 1)
    if (index > 0 && library[0] === card) library.splice(index, 0, library.shift()!)
    addLog(table, actor, ['put ', cardPart(card), index > 0 ? ' back into the library' : ' back on top of the library'])
    return true
  }
  // Its old battlefield, unless that player has conceded since: then your own.
  const field = back.zone === 'battlefield' && table.players.some(player => player.key === back.controller && !player.conceded) ? back.controller : undefined
  if (!moveCard(table, actor, card, { zone: back.zone, controller: field, x: back.x, y: back.y }, false, true)) return false
  if (back.zone === 'hand') addLog(table, actor, ['took ', cardPart(card), ' back into hand'])
  return true
}

function advanceTurn(table: PlayTable) {
  table.endStep = undefined
  // Combat is over once the turn passes.
  table.attacks = undefined
  // Mana empties between turns: the lands stay tapped, their symbols beside the portraits go.
  for (const card of table.cards.values()) delete card.mana
  for (const player of table.players) delete player.extraMana
  const count = table.players.length
  const seatInRound = (index: number) => (index - table.startIndex + count) % count
  for (let offset = 1; offset <= count; offset++) {
    const next = (table.turnIndex + offset) % count
    if (table.players[next]!.conceded) continue
    // Every player has had a turn once play wraps back around to the first seat.
    if (seatInRound(next) <= seatInRound(table.turnIndex)) {
      table.turnNumber++
      endRound(table)
    }
    table.turnIndex = next
    break
  }
}

// A land just tapped shows its mana beside its controller's portrait, none of it spent yet.
function tapForMana(card: LiveCard) {
  if (isLandCard(card)) card.mana = { used: [] }
}

function passTurn(table: PlayTable, seat: Seat) {
  advanceTurn(table)
  const next = table.players[table.turnIndex]!
  const entry = addLog(table, seat, [next.key === seat.key ? `took another turn · turn ${table.turnNumber}` : `passed the turn to ${shown(next.name)} · turn ${table.turnNumber}`])
  entry.kind = 'turn'
  entry.turn = shown(next.name)
}

// ── End step ────────────────────────────────────────────────────────────────

function viewEndStep({ endsAt, ...step }: EndStep & { endsAt: number }) {
  return { ...step, leftMs: Math.max(0, endsAt - Date.now()) }
}

// The player on turn wants to pass: asks every other player at the table whether they act in
// the end step. False when there is nobody to ask, or it is not theirs to ask: then the
// ordinary pass decides.
export function openEndStep(table: PlayTable, actorKey: string, online: Set<string>, now = Date.now()) {
  const seat = table.players[table.turnIndex]
  if (!seat || seat.key !== actorKey || seat.conceded || table.endStep) return false
  const asked = table.players.filter(player => player.key !== actorKey && !player.conceded && online.has(player.key)).map(player => player.key)
  if (!asked.length) return false
  table.endStep = { by: actorKey, open: true, asked, answered: [], responding: [], endsAt: now + END_STEP_MS }
  return true
}

// Where the end step stands: 'asking' while answers are awaited, 'holding' while someone
// responds, 'over' when the turn can pass. Closes the question once its time is up or everyone
// still at the table has answered. A responder who lost the connection may come back, so only
// conceding ends their response.
export function updateEndStep(table: PlayTable, online: Set<string>, now = Date.now()): 'asking' | 'holding' | 'over' | undefined {
  const step = table.endStep
  if (!step) return undefined
  step.responding = step.responding.filter(key => stillInGame(table, key))
  const open = step.asked.filter(key => !step.answered.includes(key) && stillInGame(table, key) && online.has(key))
  if (step.open && open.length && now < step.endsAt) return 'asking'
  step.open = false
  return step.responding.length ? 'holding' : 'over'
}

// Passes the turn once the end step is over.
export function finishEndStep(table: PlayTable) {
  const seat = table.players[table.turnIndex]
  if (!table.endStep || !seat || seat.key !== table.endStep.by) return false
  passTurn(table, seat)
  tidyReveals(table)
  trackStats(table)
  return true
}

// An attack ends once its creature leaves the battlefield or comes under the control of the
// player it attacked, or either player is out of the game.
function pruneAttacks(table: PlayTable) {
  if (!table.attacks) return
  for (const [id, target] of Object.entries(table.attacks)) {
    const card = table.cards.get(id)
    if (!card || card.zone !== 'battlefield' || card.controller === target || !stillInGame(table, target) || !stillInGame(table, card.controller)) delete table.attacks[id]
  }
  if (!Object.keys(table.attacks).length) table.attacks = undefined
}

// online: the players who have the table open right now, for the restart vote.
export function applyTableAction(table: PlayTable, actorKey: string, payload: unknown, online = new Set<string>()): boolean {
  const seat = table.players.find(player => player.key === actorKey)
  const before = seat && beforeAction(table, seat, payload)
  const applied = applyAction(table, actorKey, payload, online)
  if (applied) {
    tidyReveals(table)
    pruneAttacks(table)
    trackStats(table)
    // Counted for the game's statistics while it runs (server/utils/playTally).
    if (seat && before && table.stats?.endedAt === undefined) tallyAction(table, seat, payload, before)
    // Three turns passed having only drawn: IS MAYONNAISE AN INSTRUMENT? (server/utils/mayonnaise).
    if (seat && before) noteMayonnaise(table, seat, payload, before)
    // What is on the board may bring unlocks, most of them at once (server/utils/boardUnlocks).
    noteBoard(table)
    // Cards drawn, tokens made, lands and Swamps tapped, tokens removed: JACE BELEREN, MOB BOSS, NISSA REVANE, DARK RITUAL, SKULLCLAMP (server/utils/tallyUnlocks).
    noteTallyUnlocks(table)
    // The first player at 0 life before round 6: LEEEEEROY JENKIIIINS! (server/utils/leeroy).
    noteLeeroy(table)
    // A creature card and three Equipment in one pile: GODO, BANDIT WARLORD (server/utils/godo).
    noteGodo(table)
    // A creature with 40 power, Equipment and areas included: ONE PUNCH MEN (server/utils/saitama).
    noteSaitama(table)
    // A creature at exactly 19/6: YARGLE AND MUTANI (server/utils/yargle).
    noteYargle(table)
    // Creatures with 100 power together: SURVIVAL OF THE FITTEST (server/utils/vorinclex).
    noteVorinclex(table)
  }
  return applied
}

function applyAction(table: PlayTable, actorKey: string, payload: unknown, online: Set<string>): boolean {
  const seat = table.players.find(player => player.key === actorKey)
  if (!seat || !payload || typeof payload !== 'object') return false
  const action = payload as Record<string, unknown>
  // A player who conceded can only come back in.
  if (seat.conceded && action.type !== 'unconcede') return false
  const hand = () => [...table.cards.values()].filter(card => card.owner === seat.key && card.zone === 'hand')

  switch (action.type) {
    case 'draw':
      if (seat.bottomRemaining || !seat.library.length) return false
      // THE ONE RING (server/utils/oneRing): now and then it comes instead, and the library keeps its card.
      if (!maybeDrawRing(table, seat)) draw(table, seat, 1)
      countDraw(table, seat)
      logCount(table, seat, 'draw', count => `drew ${cardsWord(count)}`)
      return true
    case 'look': {
      const count = action.count
      if (seat.bottomRemaining || !seat.library.length || typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 100) return false
      // Scry and surveil take cards to the private scry zone, top card first.
      const taken = draw(table, seat, count, 'look')
      // Different cards in the scry zone count towards THE FATE SHIFTER (server/utils/aminatou).
      noteScried(table, seat, taken.map(card => card.id))
      const look: LookResult = { mode: action.mode === 'surveil' ? 'surveil' : 'scry', count: taken.length, top: 0, bottom: 0, hand: 0, yard: [], other: [] }
      addLog(table, seat, renderLook(look), `look:${seat.key}`).look = look
      return true
    }
    case 'mill': {
      const count = action.count
      if (seat.bottomRemaining || !seat.library.length || typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 100) return false
      const milled = draw(table, seat, count, 'graveyard')
      for (const card of milled) tallyGraveyardCard(table, card)
      addLog(table, seat, [`milled ${cardsWord(milled.length)}: `, ...joinParts(milled.map(card => [cardPart(card)]))])
      return true
    }
    case 'fetchBasic': {
      const name = typeof action.name === 'string' ? action.name.toLowerCase() : ''
      const zone = action.zone === 'hand' || action.zone === 'battlefield' ? action.zone : undefined
      if (!name || !zone || seat.bottomRemaining) return false
      const card = seat.library.find(entry => isBasicLandCard(entry) && entry.name.toLowerCase() === name)
      if (!card || !moveCard(table, seat, card, { zone }, false, true)) return false
      seat.searching = false
      shuffleLibrary(seat)
      // Into a hand it would vanish from sight: everyone sees it on its way there.
      if (zone === 'hand') table.fetched = { id: randomUUID(), by: seat.key, card: card.id, name: card.name, ...(card.image ? { image: card.image } : {}), at: Date.now() }
      addLog(table, seat, ['searched their library for ', cardPart(card), `, put it ${zone === 'hand' ? 'into their hand' : 'onto the battlefield'} and shuffled`])
      return true
    }
    case 'shuffle':
      seat.searching = false
      shuffleLibrary(seat)
      addLog(table, seat, ['shuffled their library'])
      return true
    case 'mulligan':
      if (seat.kept) return false
      for (const card of hand()) {
        table.cards.delete(card.id)
        // The One Ring was never in the deck (server/utils/oneRing).
        if (card.ring) continue
        card.zone = 'library'
        seat.library.push(card)
      }
      seat.mulligans++
      seat.searching = false
      shuffleLibrary(seat)
      draw(table, seat, 7)
      addLog(table, seat, [`took mulligan ${seat.mulligans} and shuffled their library`])
      return true
    case 'keep':
      if (seat.kept) return false
      seat.kept = true
      seat.bottomRemaining = Math.min(hand().length, Math.max(0, seat.mulligans - 1))
      return true
    case 'search':
      if (!seat.searching) addLog(table, seat, ['searched their library'])
      seat.searching = true
      return true
    case 'closeSearch':
      seat.searching = false
      return true
    case 'untap':
      for (const card of table.cards.values()) {
        if (card.controller === seat.key && card.zone === 'battlefield') {
          card.tapped = false
          delete card.mana
        }
      }
      return true
    case 'pass': {
      if (table.players[table.turnIndex]?.key !== seat.key) return false
      // The others still have time to answer; after that, the player on turn may pass anyway.
      if (table.endStep?.open && Date.now() < table.endStep.endsAt) return false
      passTurn(table, seat)
      return true
    }
    case 'endStep': {
      const step = table.endStep
      if (!step || typeof action.respond !== 'boolean') return false
      if (!action.respond && step.responding.includes(seat.key)) {
        step.responding = step.responding.filter(key => key !== seat.key)
        return true
      }
      if (!step.open || !step.asked.includes(seat.key) || step.answered.includes(seat.key)) return false
      step.answered.push(seat.key)
      if (action.respond) {
        step.responding.push(seat.key)
        addLog(table, seat, ['responds in the end step'])
      }
      return true
    }
    case 'concede':
      seat.conceded = true
      seat.searching = false
      if (table.players[table.turnIndex]?.key === seat.key) advanceTurn(table)
      addLog(table, seat, ['conceded'])
      settleRestartVote(table, online)
      return true
    case 'unconcede':
      if (!seat.conceded) return false
      seat.conceded = false
      addLog(table, seat, ['rejoined the game'])
      return true
    case 'life':
    case 'damage': {
      const player = table.players.find(entry => entry.key === action.player)
      if (!player || player.conceded || !validDelta(action.delta)) return false
      // A locked life total belongs to its player alone.
      if (player.lifeLocked && player.key !== seat.key) return false
      if (action.type === 'life') {
        player.life = Math.min(9999, Math.max(-9999, player.life + action.delta))
        logLife(table, seat, player, action.delta, action.ping === 'all' || action.ping === 'opponents' ? action.ping : undefined)
      } else {
        const commander = table.players.flatMap(entry => entry.commanders).find(entry => entry.id === action.commander)
        if (!commander) return false
        const previous = player.damage[commander.id] ?? 0
        const next = Math.min(999, Math.max(0, previous + action.delta))
        if (next === previous) return false
        player.damage[commander.id] = next
        player.life = Math.min(9999, Math.max(-9999, player.life - (next - previous)))
        logDamage(table, seat, player, commander, next - previous, next)
        // A one-shot may unlock Sniper for the commander's owner (server/utils/sniper), 21 from
        // your own commander "Et tu, Brute?" (server/utils/brute).
        const owner = table.players.find(entry => entry.commanders.some(own => own.id === commander.id))
        if (owner) {
          noteCommanderDamage({ table, target: player.key, commander: commander.id, owner, previous, next })
          noteOwnCommanderDamage({ table, target: player, owner: owner.key, previous, next })
          // Hit by their own commander while someone else controls it: WOLOLO (server/utils/wololo).
          noteConvertedCommander(table, { target: player.key, owner: owner.key, name: commander.name, previous, next })
        }
      }
      // Touched by another player before they locked it: no THE UNTOUCHABLE for them (server/utils/gameUnlocks).
      if (player.key !== seat.key) tallyLifeTouched(table, player.key)
      return true
    }
    case 'lockLife':
      if (typeof action.locked !== 'boolean') return false
      seat.lifeLocked = action.locked || undefined
      // Locked before anyone else changed it: THE UNTOUCHABLE, if they lose 20 life (server/utils/gameUnlocks).
      if (action.locked) tallyLifeLock(table, seat.key)
      return true
    case 'addMana': {
      const type = MANA_TYPES.find(entry => entry === action.mana)
      const pool = seat.extraMana ??= []
      if (!type || pool.length >= MAX_EXTRA_MANA) return false
      pool.push({ id: randomUUID(), type })
      return true
    }
    case 'extraMana': {
      const pool = seat.extraMana ?? []
      const index = pool.findIndex(entry => entry.id === action.id)
      const mana = pool[index]
      if (!mana) return false
      if (action.remove) pool.splice(index, 1)
      else mana.used = !mana.used || undefined
      if (!pool.length) delete seat.extraMana
      return true
    }
    case 'roll': {
      const sides = action.sides
      if (typeof sides !== 'number' || !Number.isInteger(sides) || sides < 2 || sides > MAX_DIE_SIDES) return false
      const heads = sides === 2 && randomInt(2) === 1
      logSetting(table, seat, sides === 2
        ? `flipped a coin: ${heads ? 'heads' : 'tails'}`
        : `rolled a d${sides}: ${randomInt(sides) + 1}`)
      if (sides === 2) {
        // The first coin flip ever (MANACRYPT: server/utils/manacrypt, right away).
        noteCoinFlip(table, seat)
        // Five the same in a row within an hour: STATISTICALLY IMPROBABLE (server/utils/improbable, right away).
        noteImprobableFlip(table, seat, heads)
      }
      // The first d20 ever: DUNGEONS AND DRAGONS (server/utils/manacrypt, right away).
      if (sides === 20) noteD20Roll(table, seat)
      return true
    }
    case 'rollStart': {
      // Only before the first round is over, so a stray click cannot hand someone an extra turn.
      const candidates = table.players.flatMap((player, index) => player.conceded ? [] : [index])
      if (table.turnNumber !== 1 || candidates.length < 2) return false
      const first = candidates[randomInt(candidates.length)]!
      table.turnIndex = table.startIndex = first
      logSetting(table, seat, `rolled for the starting player: ${shown(table.players[first]!.name)} goes first`)
      return true
    }
    case 'shuffleSeats': {
      // The same player keeps the turn and the round still counts from the same first player.
      const current = table.players[table.turnIndex]!.key
      const start = table.players[table.startIndex]!.key
      const seats = [...table.players]
      for (let index = seats.length - 1; index > 0; index--) {
        const other = randomInt(index + 1)
        ;[seats[index], seats[other]] = [seats[other]!, seats[index]!]
      }
      table.players = seats
      table.turnIndex = seats.findIndex(player => player.key === current)
      table.startIndex = seats.findIndex(player => player.key === start)
      logSetting(table, seat, `randomized the seating: ${seats.map(player => shown(player.name)).join(' → ')}`)
      return true
    }
    case 'restart': {
      // Asking starts a vote; everyone at the table has to agree before anything is reset.
      if (table.restartVote || table.finishVote) return false
      const required = table.players.filter(player => !player.conceded && (player.key === seat.key || online.has(player.key))).map(player => player.key)
      table.restartVote = { by: seat.key, required, accepted: [seat.key] }
      if (required.length > 1) logEvent(table, seat, 'asked to restart the game')
      settleRestartVote(table, online)
      return true
    }
    case 'restartVote': {
      const vote = table.restartVote
      if (!vote || !vote.required.includes(seat.key) || typeof action.accept !== 'boolean') return false
      if (!action.accept) {
        table.restartVote = undefined
        logEvent(table, seat, vote.by === seat.key ? 'withdrew the restart' : 'declined to restart the game')
        return true
      }
      if (!vote.accepted.includes(seat.key)) vote.accepted.push(seat.key)
      settleRestartVote(table, online)
      return true
    }
    case 'stack':
      if (typeof action.open !== 'boolean' || action.open === Boolean(table.stackOpen)) return false
      // Spells waiting on the stack keep it open for everyone.
      if (!action.open && [...table.cards.values()].some(card => card.zone === 'stack')) return false
      table.stackOpen = action.open
      return true
    // Anyone at the table may reorder the stack, their own spells and the others' alike.
    // index is the card's new place, counted from the bottom; the top of the stack is last.
    case 'stackOrder': {
      const stack = [...table.cards.values()].filter(card => card.zone === 'stack')
      const from = stack.findIndex(card => card.id === action.id)
      if (from < 0 || typeof action.index !== 'number' || !Number.isInteger(action.index)) return false
      const to = Math.max(0, Math.min(action.index, stack.length - 1))
      if (to === from) return false
      const [card] = stack.splice(from, 1) as [LiveCard]
      stack.splice(to, 0, card)
      // The stack is the stack cards in table order: setting them again in the new order moves
      // them behind every other card, whose own order stays as it was.
      for (const entry of stack) {
        table.cards.delete(entry.id)
        table.cards.set(entry.id, entry)
      }
      const where = to === stack.length - 1 ? ' to the top of the stack' : to === 0 ? ' to the bottom of the stack' : to > from ? ' up the stack' : ' down the stack'
      addLog(table, seat, ['moved ', namedInLog(card), where])
      return true
    }
    case 'discardRandom': {
      // The table picks, so everyone can trust the card was not chosen.
      const cards = seat.kept ? hand() : []
      const card = cards[randomInt(Math.max(1, cards.length))]
      if (!card || !moveCard(table, seat, card, { zone: 'graveyard' }, false, true)) return false
      logEvent(table, seat, `discarded ${card.name} at random`, ['discarded ', cardPart(card), ' at random'])
      return true
    }
    case 'revealHand': {
      const viewer = table.players.find(player => player.key === action.to && player.key !== seat.key && !player.conceded)
      const cards = hand()
      if (!viewer || !cards.length) return false
      // Showing it again shows the hand as it is now.
      table.reveals = [
        ...(table.reveals ?? []).filter(reveal => reveal.by !== seat.key || reveal.to !== viewer.key),
        { by: seat.key, to: viewer.key, cards: cards.map(entry => entry.id) },
      ]
      logEvent(table, seat, `showed their hand to ${shown(viewer.name)}`)
      return true
    }
    case 'endReveal': {
      // Either side ends it: the player showing their hand, or the one looking at it.
      const reveals = table.reveals ?? []
      const rest = reveals.filter(reveal => reveal.by !== action.by || reveal.to !== action.to || (seat.key !== reveal.by && seat.key !== reveal.to))
      if (rest.length === reveals.length) return false
      table.reveals = rest
      return true
    }
    case 'turnTimer': {
      const minutes = action.minutes
      if (minutes !== 0 && !TURN_TIMER_MINUTES.includes(minutes as typeof TURN_TIMER_MINUTES[number])) return false
      if ((table.turnTimer ?? 0) === minutes) return false
      // Turned on mid-turn, the clock starts now rather than holding the turn to time already spent.
      if (!table.turnTimer) restartTurnClock(table)
      table.turnTimer = (minutes as number) || undefined
      logSetting(table, seat, minutes ? `set a turn timer of ${minutes} minutes` : 'turned the turn timer off')
      return true
    }
    case 'markHandCard': {
      const id = typeof action.id === 'string' ? action.id : ''
      const card = table.cards.get(id)
      const shownToYou = card?.zone === 'hand' && table.reveals?.some(reveal => reveal.to === seat.key && reveal.by === card.owner && reveal.cards.includes(id))
      if (!shownToYou) return false
      const marks = table.marks ??= {}
      if (marks[id]) delete marks[id]
      else marks[id] = seat.key
      return true
    }
    case 'token': {
      const name = typeof action.name === 'string' ? action.name.trim().slice(0, 100) : ''
      if (!name || tokenCount(table, seat) >= MAX_TOKENS) return false
      // Tokens a card makes come with their Scryfall art; the link is built here, never taken from the client.
      const image = typeof action.scryfallId === 'string' ? scryfallImage(action.scryfallId) : undefined
      // Its type line and loyalty were looked up by the socket before the action came here.
      const face = image ? knownTokenFace(action.scryfallId) : undefined
      const token = makeCard(seat.key, {
        name, ...(image ? { image } : {}),
        ...(face?.typeLine ? { typeLine: face.typeLine } : {}), ...(face?.loyalty ? { loyalty: face.loyalty } : {}),
        ...(face?.power ? { power: face.power } : {}), ...(face?.toughness ? { toughness: face.toughness } : {}),
      }, 'battlefield')
      token.token = true
      token.note = typeof action.note === 'string' ? action.note.trim().slice(0, 500) : ''
      enterWithLoyalty(token)
      placeNew(table, seat, token, percent(action.x, FIELD_MAX_X), percent(action.y, FIELD_MAX_Y))
      table.cards.set(token.id, token)
      addLog(table, seat, ['created a token: ', cardPart(token)])
      return true
    }
    case 'stackItem': {
      // Anything that uses the stack without a card for it, a trigger or an ability, by name.
      const name = typeof action.name === 'string' ? action.name.trim().slice(0, 100) : ''
      if (!name || tokenCount(table, seat) >= MAX_TOKENS) return false
      const item = makeCard(seat.key, { name }, 'stack')
      item.token = true
      item.ability = true
      table.cards.set(item.id, item)
      table.stackOpen = true
      addLog(table, seat, ['put ', cardPart(item), ' on the stack'])
      return true
    }
    case 'clone': {
      // A copy of any card you can see lands on your own battlefield as a token, or on top of
      // the stack, as a copied spell does.
      const source = table.cards.get(typeof action.id === 'string' ? action.id : '')
      if (!source || !visibleTo(source, seat.key) || tokenCount(table, seat) >= MAX_TOKENS) return false
      const { name, image, backImage, text, typeLine, tokens, ability, loyalty, manaCost, power, toughness } = source
      const onStack = action.zone === 'stack'
      const copy = makeCard(seat.key, { name, image, backImage, text, typeLine, tokens, loyalty, manaCost, power, toughness }, onStack ? 'stack' : 'battlefield')
      copy.token = true
      copy.copy = true
      copy.transformed = Boolean(source.transformed && backImage)
      if (source.note) copy.note = source.note
      // A copy of a planeswalker enters with the printed loyalty, not the counters on the original.
      enterWithLoyalty(copy)
      if (onStack) {
        // A copied trigger is still a trigger; it cannot be made onto the battlefield.
        if (ability) copy.ability = true
        table.cards.set(copy.id, copy)
        table.stackOpen = true
        addLog(table, seat, ['put a copy of ', source.faceDown ? 'a face-down card' : cardPart(source), ' on the stack'])
        return true
      }
      if (ability) return false
      const beside = source.zone === 'battlefield' && source.controller === seat.key
      placeNew(
        table, seat, copy,
        percent(action.x, FIELD_MAX_X) ?? (beside && source.x !== undefined ? Math.min(FIELD_MAX_X, source.x + 3) : undefined),
        percent(action.y, FIELD_MAX_Y) ?? (beside && source.y !== undefined ? Math.min(FIELD_MAX_Y, source.y + 3) : undefined),
      )
      table.cards.set(copy.id, copy)
      addLog(table, seat, ['created a copy of ', source.faceDown ? 'a face-down card' : cardPart(source)])
      return true
    }
    // Your creatures on the battlefield attack another player still in the game. A creature
    // already attacking someone else turns on the new player.
    case 'attack': {
      const target = table.players.find(player => player.key === action.target)
      if (!target || target.key === seat.key || target.conceded || !Array.isArray(action.ids)) return false
      const attacks = table.attacks ?? {}
      const fresh = action.ids.slice(0, MAX_BATCH).flatMap((id) => {
        const card = typeof id === 'string' ? table.cards.get(id) : undefined
        if (!card || card.zone !== 'battlefield' || card.controller !== seat.key || card.ability || attacks[card.id] === target.key) return []
        attacks[card.id] = target.key
        return [card]
      })
      if (!fresh.length) return false
      table.attacks = attacks
      // A Vehicle among them: THE RACE (handed out at once, server/utils/immediateUnlocks).
      if (fresh.some(isVehicle)) noteTableUnlock(table, 'anakin', seat)
      addLog(table, seat, [`attacks ${shown(target.name)} with `, ...joinParts(fresh.map(card => [namedInLog(card)]))])
      return true
    }
    // Takes your creatures out of combat: those given, or all of them.
    case 'attackClear': {
      const attacks = table.attacks
      if (!attacks) return false
      const ids = Array.isArray(action.ids) ? new Set(action.ids.filter(id => typeof id === 'string')) : undefined
      let changed = false
      for (const id of Object.keys(attacks)) {
        if ((ids && !ids.has(id)) || table.cards.get(id)?.controller !== seat.key) continue
        delete attacks[id]
        changed = true
      }
      return changed
    }
    case 'area': {
      const x = percent(action.x, 98)
      const y = percent(action.y, 98)
      const w = percent(action.w, 100)
      const h = percent(action.h, 100)
      const text = typeof action.text === 'string' ? action.text.trim().slice(0, AREA_TEXT_MAX) : ''
      const areas = table.areas ??= []
      if (x === undefined || y === undefined || w === undefined || h === undefined || w < 2 || h < 2) return false
      if (areas.filter(area => area.owner === seat.key).length >= MAX_AREAS) return false
      areas.push({ id: randomUUID(), owner: seat.key, x, y, w: Math.min(w, 100 - x), h: Math.min(h, 100 - y), text })
      return true
    }
    case 'areaText':
    case 'areaMove':
    case 'areaDelete': {
      const area = table.areas?.find(entry => entry.id === action.id && entry.owner === seat.key)
      if (!area) return false
      if (action.type === 'areaDelete') {
        table.areas = table.areas!.filter(entry => entry !== area)
      } else if (action.type === 'areaText') {
        if (typeof action.text !== 'string') return false
        area.text = action.text.trim().slice(0, AREA_TEXT_MAX)
      } else {
        // A new size too, when an edge was dragged: at least 2% each way, and inside the play area.
        const resized = action.w !== undefined || action.h !== undefined
        const w = resized ? percent(action.w, 100) : area.w
        const h = resized ? percent(action.h, 100) : area.h
        if (w === undefined || h === undefined || w < 2 || h < 2) return false
        const x = percent(action.x, 100 - w)
        const y = percent(action.y, 100 - h)
        if (x === undefined || y === undefined) return false
        area.x = x
        area.y = y
        area.w = w
        area.h = h
      }
      return true
    }
    case 'line': {
      const color = LINE_COLORS.find(entry => entry === action.color)
      const width = LINE_WIDTHS.find(entry => entry === action.width)
      if (!color || !width || !Array.isArray(action.lines)) return false
      const drawn: TableLine[] = []
      for (const piece of action.lines.slice(0, MAX_LINE_PIECES)) {
        if (!piece || typeof piece !== 'object') continue
        const { seat: on, points } = piece as Record<string, unknown>
        if (typeof on !== 'string' || !table.players.some(player => player.key === on)) continue
        if (!Array.isArray(points) || points.length < 4 || points.length % 2 || points.length > MAX_LINE_POINTS * 2) continue
        const spots = points.map(value => percent(value, 100))
        if (spots.some(value => value === undefined)) continue
        drawn.push({ id: randomUUID(), by: seat.key, seat: on, color, width, points: spots.map(value => Math.round(value! * 10) / 10) })
      }
      if (!drawn.length) return false
      // Your oldest lines make room for the new ones, by count and by how much there is to send.
      const lines = [...(table.lines ?? []), ...drawn]
      const dropped = new Set<TableLine>()
      let count = 0
      let points = 0
      for (const line of [...lines].reverse()) {
        if (line.by !== seat.key) continue
        count++
        points += line.points.length / 2
        if (count > MAX_LINES || points > MAX_LINES_POINTS) dropped.add(line)
      }
      table.lines = lines.filter(line => !dropped.has(line))
      return true
    }
    // The lines you drew anywhere, and anyone's lines on your own battlefield.
    case 'lineErase':
    case 'lineClear': {
      const ids = action.type === 'lineClear' ? undefined
        : new Set(Array.isArray(action.ids) ? action.ids.slice(0, 500).filter(id => typeof id === 'string') : [])
      const lines = table.lines ?? []
      const kept = lines.filter(line => (ids && !ids.has(line.id)) || (line.by !== seat.key && line.seat !== seat.key))
      if (kept.length === lines.length) return false
      table.lines = kept
      return true
    }
  }

  // Several selected cards at once: each moves or taps as if done one by one, in the
  // order given. Cards you cannot handle are skipped; it counts if any changed.
  if (action.type === 'moveMany' || action.type === 'tapMany') {
    const entries = Array.isArray(action.cards) ? action.cards.slice(0, MAX_BATCH) : []
    let changed = false
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string') continue
      const card = table.cards.get(entry.id)
      if (!card || !canHandle(card, seat.key)) continue
      if (action.type === 'tapMany') {
        if (card.zone !== 'battlefield' || typeof action.tapped !== 'boolean') continue
        changed = card.tapped !== action.tapped || changed
        if (!card.tapped && action.tapped) {
          tallyLandTap(table, card)
          tapForMana(card)
        }
        if (!action.tapped) delete card.mana
        card.tapped = action.tapped
      } else {
        changed = moveCard(table, seat, card, {
          zone: action.zone, bottom: action.bottom, faceDown: action.faceDown, controller: action.controller,
          x: entry.x, y: entry.y,
        }) || changed
      }
    }
    // The "Discard whole hand" button (TINYBONES, DISCARD PARTY: server/utils/tinybones, right away).
    if (changed && action.type === 'moveMany' && action.discardHand === true && action.zone === 'graveyard' && !hand().length) {
      noteDiscardedHand(table, seat)
    }
    return changed
  }

  const id = typeof action.id === 'string' ? action.id : ''
  if (id === LIBRARY_TOP) {
    const top = seat.library[0]
    if (!top) return false
    if (action.type === 'highlight') return moveCard(table, seat, top, { zone: 'highlight' }, true)
    if (action.type !== 'move') return false
    // Drawn by hand: the One Ring may come instead, as for the draw action (server/utils/oneRing).
    if (action.zone === 'hand' && !seat.bottomRemaining && maybeDrawRing(table, seat)) {
      countDraw(table, seat)
      logCount(table, seat, 'draw', count => `drew ${cardsWord(count)}`)
      return true
    }
    return moveCard(table, seat, top, action, true)
  }
  const card = table.cards.get(id) ?? (seat.searching ? seat.library.find(entry => entry.id === id) : undefined)
  if (!card || !canEdit(card, seat.key)) return false
  // Someone else's card on the stack: moved, flipped, transformed or noted, never held up.
  if (!canHandle(card, seat.key) && (!(STACK_EDITS as readonly unknown[]).includes(action.type) || action.zone === 'highlight')) return false
  if (action.type === 'move') return moveCard(table, seat, card, action)
  if (action.type === 'highlight') return card.zone === 'highlight' ? putBack(table, seat, card) : moveCard(table, seat, card, { zone: 'highlight' })
  if (action.type === 'delete') {
    if (!card.token) return false
    // Counted for SKULLCLAMP (server/utils/tallyUnlocks).
    if (isCreatureToken(card)) tallyTokenDeleted(table, seat.key)
    table.cards.delete(card.id)
    logGone(table, seat, card, Boolean(card.faceDown), card.zone === 'battlefield' && isCreature(card))
    return true
  }
  if (action.type === 'tax' && card.commander && validDelta(action.delta)) {
    card.casts = Math.min(99, Math.max(0, (card.casts ?? 0) + action.delta))
    return true
  }
  if (action.type === 'note' && typeof action.note === 'string') {
    card.note = action.note.trim().slice(0, 500)
    return true
  }
  if (action.type === 'pt' && card.zone === 'battlefield' && typeof action.power === 'string' && typeof action.toughness === 'string') {
    // A face-down card keeps its name out of the log.
    const named = namedInLog(card)
    const power = action.power.trim().toUpperCase()
    const toughness = action.toughness.trim().toUpperCase()
    if (!power && !toughness) {
      if (!card.pt) return false
      card.pt = undefined
      addLog(table, seat, ['took the set power and toughness off ', named])
      return true
    }
    if (!PT_VALUE.test(power) || !PT_VALUE.test(toughness)) return false
    if (card.pt?.power === power && card.pt.toughness === toughness) return false
    card.pt = { power, toughness }
    addLog(table, seat, ['set the base power and toughness of ', named, ` to ${power}/${toughness}`])
    return true
  }
  if (action.type === 'flip' && ['battlefield', 'exile', 'stack', 'highlight'].includes(card.zone)) {
    card.faceDown = !card.faceDown
    // Face down: maybe Fblthp hides on its back now; face up: he is gone (server/utils/fblthp).
    if (card.zone !== 'highlight') hideFblthp(card)
    return true
  }
  if (action.type === 'transform' && card.backImage && !card.faceDown && ['battlefield', 'stack'].includes(card.zone)) {
    card.transformed = !card.transformed
    return true
  }
  if (card.zone !== 'battlefield') return false
  if (action.type === 'tap') {
    card.tapped = !card.tapped
    if (card.tapped) {
      tallyLandTap(table, card)
      tapForMana(card)
    } else {
      delete card.mana
    }
    return true
  }
  if (action.type === 'mana') {
    const unit = action.unit
    if (!card.mana || typeof unit !== 'number' || !Number.isInteger(unit) || unit < 0 || unit > 7) return false
    const used = card.mana.used
    card.mana.used = used.includes(unit) ? used.filter(entry => entry !== unit) : [...used, unit]
    return true
  }
  if (action.type === 'counter' && typeof action.name === 'string' && validDelta(action.delta)) {
    const typed = action.name.trim().slice(0, 40)
    if (!typed) return false
    // Spell the power/toughness counters one way, so "+1/+1 " and "+1/+1" share a pile.
    const name = typed.replace(/\s+/g, '') === '+1/+1' ? '+1/+1' : typed.replace(/\s+/g, '') === '-1/-1' ? '-1/-1' : typed
    const counters = card.counters ??= []
    const index = counters.findIndex(counter => counter.name.toLowerCase() === name.toLowerCase())
    const counter = counters[index]
    if (counter) {
      counter.value = Math.min(999, counter.value + action.delta)
      if (counter.value <= 0) counters.splice(index, 1)
    } else if (action.delta > 0 && counters.length < 20) {
      counters.push({ name, value: action.delta })
    }
    // A +1/+1 and a -1/-1 counter on the same permanent cancel out (rule 704.5q).
    const plus = counters.find(entry => entry.name === '+1/+1')
    const minus = counters.find(entry => entry.name === '-1/-1')
    if (plus && minus) {
      const cancelled = Math.min(plus.value, minus.value)
      plus.value -= cancelled
      minus.value -= cancelled
      card.counters = counters.filter(entry => entry.value > 0)
    }
    return true
  }
  return false
}
