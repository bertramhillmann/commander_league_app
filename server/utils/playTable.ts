import { randomInt, randomUUID } from 'node:crypto'
import { LIBRARY_TOP, MAX_DIE_SIDES, PLAY_ZONES, type LiveTable, type PlayZone, type TableCard, type TableEvent, type TablePlayer, type TableView } from '../../utils/play'

export type TablePrefs = { playmat: string, tapLeft: boolean }
export type ImportedCard = Pick<TableCard, 'name' | 'image' | 'backImage' | 'text' | 'commander'> & { name: string }
export type LiveCard = TableCard & { name: string }
type Seat = Omit<TablePlayer, 'handCount' | 'libraryCount'> & {
  commanderName: string
  library: LiveCard[]
  searching: boolean
  kept: boolean
  bottomRemaining: number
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
}

const MAX_EVENTS = 12
// The most cards one batched move or tap may name.
export const MAX_BATCH = 80

// At the table player names always read in capitals. Only what is shown changes: the seats
// keep the stored name, which game records and profile links rely on.
const shown = (name: string) => name.toUpperCase()

function logEvent(table: PlayTable, by: Seat, text: string) {
  const events = table.events ??= []
  events.push({ id: randomUUID(), at: Date.now(), by: shown(by.name), text })
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS)
}

// Each seated player's saved table preferences, by player key; a missing key clears them.
export function applyTablePrefs(table: PlayTable, prefs: Map<string, TablePrefs>) {
  let changed = false
  for (const seat of table.players) {
    const playmat = prefs.get(seat.key)?.playmat || undefined
    const tapLeft = prefs.get(seat.key)?.tapLeft || undefined
    if (seat.playmat !== playmat || seat.tapLeft !== tapLeft) {
      seat.playmat = playmat
      seat.tapLeft = tapLeft
      changed = true
    }
  }
  return changed
}

function makeCard(owner: string, card: ImportedCard, zone: PlayZone): LiveCard {
  return { ...card, id: randomUUID(), owner, controller: owner, zone, tapped: false, faceDown: false, transformed: false }
}

function shuffle(cards: LiveCard[]) {
  for (let index = cards.length - 1; index > 0; index--) {
    const other = randomInt(index + 1)
    ;[cards[index], cards[other]] = [cards[other]!, cards[index]!]
  }
}

function draw(table: PlayTable, seat: Seat, count: number, zone: PlayZone = 'hand') {
  for (const card of seat.library.splice(0, count)) {
    card.zone = zone
    table.cards.set(card.id, card)
  }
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
    shuffle(seat.library)
    draw(table, seat, 7)
  }
  return table
}

// Back to the start with the same decks and seats: tokens are gone, every card returns to its
// owner's library or command zone untouched, life and damage reset, a random player goes first
// and everyone draws a fresh opening hand to keep or mulligan.
function restartPlayTable(table: PlayTable, by: Seat) {
  const cards = [...table.cards.values()]
  table.cards = new Map()
  for (const seat of table.players) {
    const own = [...seat.library, ...cards.filter(card => card.owner === seat.key && !card.token)]
    seat.library = []
    for (const card of own) {
      const fresh: LiveCard = {
        ...card, controller: seat.key, zone: card.commander ? 'command' : 'library',
        tapped: false, faceDown: false, transformed: false,
      }
      for (const key of ['x', 'y', 'note', 'counters', 'casts'] as const) delete fresh[key]
      if (card.commander) table.cards.set(fresh.id, fresh)
      else seat.library.push(fresh)
    }
    Object.assign(seat, { life: 40, damage: {}, mulligans: 0, searching: false, kept: false, bottomRemaining: 0, conceded: false })
    shuffle(seat.library)
    draw(table, seat, 7)
  }
  table.turnIndex = table.startIndex = randomInt(table.players.length)
  table.turnNumber = 1
  table.stackOpen = false
  table.startedAt = Date.now()
  logEvent(table, by, `restarted the game: ${shown(table.players[table.turnIndex]!.name)} goes first`)
}

// Anyone without a seat is a spectator: they see only public cards, never a hand,
// the scry zone, a library or the face of a face-down card.
export function viewPlayTable(
  table: PlayTable, viewer: string,
  audience: { online: Set<string>, spectators: number } = { online: new Set(), spectators: 0 },
): TableView {
  const seat = table.players.find(player => player.key === viewer)
  const cards = [...table.cards.values()]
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
      commanders: player.commanders, mulligans: player.mulligans, conceded: player.conceded,
      online: audience.online.has(player.key),
      playmat: player.playmat,
      tapLeft: player.tapLeft,
      libraryCount: player.library.length,
      handCount: cards.filter(card => card.owner === player.key && card.zone === 'hand').length,
    })),
    cards: cards.flatMap<TableCard>((card) => {
      if ((card.zone === 'hand' || card.zone === 'look') && (!seat || card.owner !== viewer)) return []
      if (!card.faceDown || (seat && card.controller === viewer)) return [card]
      const { id, owner, controller, zone, tapped, faceDown, x, y, counters } = card
      return [{ id, owner, controller, zone, tapped, faceDown, transformed: false, x, y, counters }]
    }),
    // Events logged before names were capitalized still show their actor in capitals.
    events: (table.events ?? []).map(event => ({ ...event, by: shown(event.by) })),
    stackOpen: Boolean(table.stackOpen),
    ...(seat?.searching ? { library: [...seat.library] } : {}),
  }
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

function moveCard(table: PlayTable, actor: Seat, card: LiveCard, action: Record<string, unknown>) {
  if (typeof action.zone !== 'string' || !Object.hasOwn(PLAY_ZONES, action.zone)) return false
  const zone = action.zone as PlayZone
  if (zone === 'command' && !card.commander) return false
  if (actor.bottomRemaining && (card.zone !== 'hand' || zone !== 'library' || action.bottom !== true)) return false
  if (zone === card.zone && zone !== 'battlefield' && zone !== 'library') return true
  const owner = table.players.find(player => player.key === card.owner)!
  const field = table.players.find(player => player.key === action.controller && !player.conceded)
  if (zone === 'battlefield' && action.controller !== undefined && !field) return false
  const staysOnField = zone === 'battlefield' && card.zone === 'battlefield'
  // Casting a commander from the command zone raises its tax by 2 the next time.
  if (card.commander && card.zone === 'command' && (zone === 'stack' || zone === 'battlefield')) {
    card.casts = Math.min(99, (card.casts ?? 0) + 1)
  }
  if (card.zone === 'library') owner.library = owner.library.filter(entry => entry.id !== card.id)
  // Reinsert cards to put newly cast spells at the end of the shared stack.
  if (!staysOnField) table.cards.delete(card.id)
  if (actor.bottomRemaining) actor.bottomRemaining--
  if (!staysOnField) {
    card.tapped = false
    card.faceDown = action.faceDown === true && ['battlefield', 'exile', 'stack'].includes(zone)
    card.transformed = false
    card.counters = undefined
  }
  card.controller = zone === 'battlefield' ? field?.key ?? actor.key : zone === 'stack' ? actor.key : owner.key
  card.zone = zone
  card.x = zone === 'battlefield' && typeof action.x === 'number' && Number.isFinite(action.x) ? Math.min(85, Math.max(0, action.x)) : undefined
  card.y = zone === 'battlefield' && typeof action.y === 'number' && Number.isFinite(action.y) ? Math.min(58, Math.max(0, action.y)) : undefined
  if (card.token && zone !== 'battlefield') return true
  if (zone === 'library') {
    if (action.bottom === true) owner.library.push(card)
    else owner.library.unshift(card)
  } else {
    table.cards.set(card.id, card)
  }
  return true
}

function advanceTurn(table: PlayTable) {
  const count = table.players.length
  const seatInRound = (index: number) => (index - table.startIndex + count) % count
  for (let offset = 1; offset <= count; offset++) {
    const next = (table.turnIndex + offset) % count
    if (table.players[next]!.conceded) continue
    // Every player has had a turn once play wraps back around to the first seat.
    if (seatInRound(next) <= seatInRound(table.turnIndex)) table.turnNumber++
    table.turnIndex = next
    break
  }
}

export function applyTableAction(table: PlayTable, actorKey: string, payload: unknown): boolean {
  const seat = table.players.find(player => player.key === actorKey)
  if (!seat || seat.conceded || !payload || typeof payload !== 'object') return false
  const action = payload as Record<string, unknown>
  const hand = () => [...table.cards.values()].filter(card => card.owner === seat.key && card.zone === 'hand')

  switch (action.type) {
    case 'draw':
      if (seat.bottomRemaining || !seat.library.length) return false
      draw(table, seat, 1)
      return true
    case 'look':
    case 'mill': {
      const count = action.count
      if (seat.bottomRemaining || typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 100) return false
      // Scry and surveil take cards to the private scry zone, top card first; mill puts them in the graveyard.
      draw(table, seat, count, action.type === 'look' ? 'look' : 'graveyard')
      return true
    }
    case 'shuffle':
      seat.searching = false
      shuffle(seat.library)
      return true
    case 'mulligan':
      if (seat.kept) return false
      for (const card of hand()) {
        table.cards.delete(card.id)
        card.zone = 'library'
        seat.library.push(card)
      }
      seat.mulligans++
      seat.searching = false
      shuffle(seat.library)
      draw(table, seat, 7)
      return true
    case 'keep':
      if (seat.kept) return false
      seat.kept = true
      seat.bottomRemaining = Math.min(hand().length, Math.max(0, seat.mulligans - 1))
      return true
    case 'search':
      seat.searching = true
      return true
    case 'closeSearch':
      seat.searching = false
      return true
    case 'untap':
      for (const card of table.cards.values()) {
        if (card.controller === seat.key && card.zone === 'battlefield') card.tapped = false
      }
      return true
    case 'pass':
      if (table.players[table.turnIndex]?.key !== seat.key) return false
      advanceTurn(table)
      return true
    case 'concede':
      seat.conceded = true
      seat.searching = false
      if (table.players[table.turnIndex]?.key === seat.key) advanceTurn(table)
      return true
    case 'life':
    case 'damage': {
      const player = table.players.find(entry => entry.key === action.player)
      if (!player || player.conceded || !validDelta(action.delta)) return false
      if (action.type === 'life') {
        player.life = Math.min(9999, Math.max(-9999, player.life + action.delta))
      } else {
        const commander = table.players.flatMap(entry => entry.commanders).find(entry => entry.id === action.commander)
        if (!commander) return false
        const previous = player.damage[commander.id] ?? 0
        const next = Math.min(999, Math.max(0, previous + action.delta))
        player.damage[commander.id] = next
        player.life = Math.min(9999, Math.max(-9999, player.life - (next - previous)))
      }
      return true
    }
    case 'roll': {
      const sides = action.sides
      if (typeof sides !== 'number' || !Number.isInteger(sides) || sides < 2 || sides > MAX_DIE_SIDES) return false
      logEvent(table, seat, sides === 2
        ? `flipped a coin: ${randomInt(2) ? 'heads' : 'tails'}`
        : `rolled a d${sides}: ${randomInt(sides) + 1}`)
      return true
    }
    case 'rollStart': {
      // Only before the first round is over, so a stray click cannot hand someone an extra turn.
      const candidates = table.players.flatMap((player, index) => player.conceded ? [] : [index])
      if (table.turnNumber !== 1 || candidates.length < 2) return false
      const first = candidates[randomInt(candidates.length)]!
      table.turnIndex = table.startIndex = first
      logEvent(table, seat, `rolled for the starting player: ${shown(table.players[first]!.name)} goes first`)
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
      logEvent(table, seat, `randomized the seating: ${seats.map(player => shown(player.name)).join(' → ')}`)
      return true
    }
    case 'restart':
      restartPlayTable(table, seat)
      return true
    case 'stack':
      if (typeof action.open !== 'boolean' || action.open === Boolean(table.stackOpen)) return false
      table.stackOpen = action.open
      return true
    case 'token': {
      const name = typeof action.name === 'string' ? action.name.trim().slice(0, 100) : ''
      if (!name || [...table.cards.values()].filter(card => card.owner === seat.key && card.token).length >= 150) return false
      const token = makeCard(seat.key, { name }, 'battlefield')
      token.token = true
      token.note = typeof action.note === 'string' ? action.note.trim().slice(0, 500) : ''
      table.cards.set(token.id, token)
      return true
    }
  }

  // Several selected cards at once: each moves or taps as if done one by one, in the
  // order given. Cards you no longer control are skipped; it counts if any changed.
  if (action.type === 'moveMany' || action.type === 'tapMany') {
    const entries = Array.isArray(action.cards) ? action.cards.slice(0, MAX_BATCH) : []
    let changed = false
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string') continue
      const card = table.cards.get(entry.id)
      if (!card || card.controller !== seat.key) continue
      if (action.type === 'tapMany') {
        if (card.zone !== 'battlefield' || typeof action.tapped !== 'boolean') continue
        changed = card.tapped !== action.tapped || changed
        card.tapped = action.tapped
      } else {
        changed = moveCard(table, seat, card, {
          zone: action.zone, bottom: action.bottom, faceDown: action.faceDown, controller: action.controller,
          x: entry.x, y: entry.y,
        }) || changed
      }
    }
    return changed
  }

  const id = typeof action.id === 'string' ? action.id : ''
  if (id === LIBRARY_TOP) {
    const top = seat.library[0]
    return action.type === 'move' && Boolean(top) && moveCard(table, seat, top!, action)
  }
  const card = table.cards.get(id) ?? (seat.searching ? seat.library.find(entry => entry.id === id) : undefined)
  if (!card || card.controller !== seat.key) return false
  if (action.type === 'move') return moveCard(table, seat, card, action)
  if (action.type === 'delete') {
    if (!card.token) return false
    table.cards.delete(card.id)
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
  if (action.type === 'flip' && ['battlefield', 'exile', 'stack'].includes(card.zone)) {
    card.faceDown = !card.faceDown
    return true
  }
  if (action.type === 'transform' && card.backImage && !card.faceDown && ['battlefield', 'stack'].includes(card.zone)) {
    card.transformed = !card.transformed
    return true
  }
  if (card.zone !== 'battlefield') return false
  if (action.type === 'tap') {
    card.tapped = !card.tapped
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
