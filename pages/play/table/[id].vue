<script setup lang="ts">
import {
  AIMED_EMOTES, AREA_TEXT_MAX, CARD_BACK_IMAGE, FBLTHP_CLICK, HUD_FADE_DEFAULT_S, HUD_FADE_MAX_S, HUD_FADE_MIN_S, MIN_RECORDED_PLAYERS, PT_VALUE, SNAP_GRIDS, STACK_STYLES, TABLE_FELTS, LIBRARY_TOP, PLAY_ZONES, PT_COUNTERS, boxOnArea, canEdit, canHandle, clearAllOfBox, clearOfBox, formatCounter, isLandCard, landOrder, landSlots,
  type CardToken, type CursorSpot, type FetchedBasic, type FieldBox, type EmoteRequest, type LifePing, type LogPart, type TableLogEntry, type PlayEvent, type PlayPlacement, type PlayZone, type SnapGrid, type StackStyle, type TableAction, type TableArea, type TableCard,
  type TableEmote, type TableEvent, type TableFelt, type TablePlayer, type TableSleeve, type TableView,
  TABLE_CHAT_LENGTH, normalizeTableChat, type TableChatMessage,
} from '~/utils/play'
import { playerColor } from '~/utils/playSpot'
import { fetchCardByName, getCardImageUrl } from '~/services/scryfallService'
import { forgetPanel, movePanel, savePanelPlace, vDraggablePanel } from '~/composables/useDraggablePanel'
import { CHANNEL_PREFIX, closeChannel, openChannel, pinChats, receiveChannelMessage, type ChannelMessage } from '~/composables/useChat'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { IntroFighter } from '~/components/games/PlayIntro.vue'
import type { CardMenuItem } from '~/utils/cardpool'
import type { Ref } from 'vue'

const { displayName, withKnownDisplayNames } = usePlayerNames()

useHead({ title: 'Commander Table · LCL' })

const state = shallowRef<TableView>()
const message = ref('')
const gameOver = ref(false)
// The recorded game's ID; empty when the game ended without a record (two players).
const finishedGame = ref('')
const deletedGame = ref(false)
// A table opened in its own tab (from Play) can close itself once the game is over.
const canCloseWindow = ref(false)
watch(gameOver, (over) => {
  if (over && import.meta.client) canCloseWindow.value = window.history.length <= 1
})
function closeWindow() {
  window.close()
  // The browser refused: go to the game history (or back to Play) instead.
  setTimeout(() => navigateTo(finishedGame.value ? `/gameList?highlight=${encodeURIComponent(finishedGame.value)}` : '/play'), 300)
}
const savingTurn = ref(false)
const finishOpen = ref(false)
const recording = ref(false)
const { isAdmin, user } = useAuth()
const route = useRoute()
const { tokensOf, lookUp } = useCardTokens()
const { connected, send } = usePlaySocket({
  table: String(route.params.id),
  receive(event) {
    if (event.type === 'cursor') {
      cursorLayer.value?.receive(event)
    } else if (event.type === 'emote') {
      receiveEmote(event)
    } else if (event.type === 'tableChat' || event.type === 'tableChatState') {
      receiveTableChat(event)
    } else if (event.type === 'table') {
      // Passing first asks the others about the end step: nothing is being saved yet.
      if (state.value?.savedAt !== event.state.savedAt || event.state.endStep) savingTurn.value = false
      noteRandomDiscard(event.state)
      settleMoves(event.state)
      state.value = event.state
      // A result put to the table, yours or someone else's, replaces the form.
      if (event.state.finishVote && finishOpen.value) {
        finishOpen.value = false
        recording.value = false
      }
    } else if (event.type === 'error') {
      message.value = withKnownDisplayNames(event.message)
      // Refused: the cards go back to where the table has them.
      forgetMoves()
      if (randomDiscard.value && !randomDiscard.value.chosen) finishRandomDiscard()
      savingTurn.value = false
      recording.value = false
    } else if (event.type === 'finished') {
      gameOver.value = true
      finishedGame.value = event.gameId ?? ''
      state.value = undefined
      finishOpen.value = false
      message.value = ''
    } else if (event.type === 'deleted') {
      deletedGame.value = true
      state.value = undefined
      finishOpen.value = false
      message.value = ''
    }
  },
  disconnected() {
    hoveredId.value = ''
    savingTurn.value = false
    recording.value = false
    forgetMoves()
    finishRandomDiscard()
    closeMenu()
    // Whoever was pointing will point again once the table is back.
    cursorLayer.value?.clear()
    cursorShare.reset()
    emoteLayer.value?.clear()
  },
  heartbeat: pingTable,
})

// The ping carries your own play area's size on screen (zoom included): the server turns your
// drags on it into pixels (server/utils/wanderer); and a card's size on it, to tell your piles
// (server/utils/godo). Sent right away on every (re)connect too.
function pingTable() {
  const seatArea = viewport.value?.querySelector<HTMLElement>('.seat--self .seat__area')
  const area = seatArea?.getBoundingClientRect()
  const probe = seatArea?.querySelector<HTMLElement>('.seat__probe')?.getBoundingClientRect()
  send({
    type: 'ping',
    // Shown or hidden: AWAY while seated (TAKING A BREAK, server/utils/takingBreak).
    visible: document.visibilityState === 'visible',
    ...(area?.width && area.height ? { field: { w: Math.round(area.width), h: Math.round(area.height) } } : {}),
    ...(area?.width && area.height && probe?.width && probe.height ? { card: { w: Math.round(probe.width * 10) / 10, h: Math.round(probe.height * 10) / 10 } } : {}),
  })
}
watch(connected, (open) => {
  if (open) void nextTick(pingTable)
})
// Shown or hidden again: the server hears it at once, not with the next ping.
const pingOnVisibility = () => { if (connected.value) pingTable() }
onMounted(() => document.addEventListener('visibilitychange', pingOnVisibility))
onBeforeUnmount(() => document.removeEventListener('visibilitychange', pingOnVisibility))

// ── Moves on their way to the table ─────────────────────────────────────────

// A card you move shows in its new place right away. Until the table answers it would otherwise
// jump back to where it was picked up for a moment, and then snap to where it was dropped.
type PendingMove = { zone: PlayZone, controller?: string, x?: number, y?: number, faceDown: boolean, timer: ReturnType<typeof setTimeout> }
const pendingMoves = shallowRef<ReadonlyMap<string, PendingMove>>(new Map())
// Long enough for a slow connection; a move the table never answers gives the card back its place.
const PENDING_MS = 3000

function expectMoves(entries: ReadonlyArray<{ id: string, x?: number, y?: number }>, move: { zone: PlayZone, controller?: string, faceDown?: boolean }) {
  const next = new Map(pendingMoves.value)
  for (const entry of entries) {
    if (entry.id === LIBRARY_TOP) continue
    clearTimeout(next.get(entry.id)?.timer)
    const battlefield = move.zone === 'battlefield'
    next.set(entry.id, {
      zone: move.zone,
      controller: battlefield ? move.controller ?? you.value : move.zone === 'stack' || move.zone === 'highlight' ? you.value : undefined,
      x: battlefield ? entry.x : undefined,
      y: battlefield ? entry.y : undefined,
      faceDown: move.faceDown === true && ['battlefield', 'exile', 'stack'].includes(move.zone),
      timer: setTimeout(() => forgetMoves([entry.id]), PENDING_MS),
    })
  }
  pendingMoves.value = next
}

function forgetMoves(ids?: Iterable<string>) {
  if (!pendingMoves.value.size) return
  const next = new Map(pendingMoves.value)
  for (const id of ids ?? [...next.keys()]) {
    clearTimeout(next.get(id)?.timer)
    next.delete(id)
  }
  if (next.size !== pendingMoves.value.size) pendingMoves.value = next
}

// The table's answer: every move it now shows is done. A card that left your sight (into a
// library, or a token taken off the battlefield) is done too.
function settleMoves(view: TableView) {
  if (!pendingMoves.value.size) return
  const byId = new Map(view.cards.map(card => [card.id, card]))
  const searched = new Set((view.library ?? []).map(card => card.id))
  const close = (a?: number, b?: number) => a === b || (a !== undefined && b !== undefined && Math.abs(a - b) < 0.05)
  forgetMoves([...pendingMoves.value].filter(([id, move]) => {
    const card = byId.get(id)
    if (!card) return move.zone === 'library' || !searched.has(id)
    return (card.zone === move.zone && (move.zone !== 'battlefield' || (close(card.x, move.x) && close(card.y, move.y))))
  }).map(([id]) => id))
}

// Discarding at random: your hand turns face down while a light skips across it, then stops on
// the card the table picked. ids: your hand when you asked; chosen: the picked card, which stays
// in your hand on your screen until the light has stopped on it; lit: the fan slot lit up.
type RandomDiscard = { ids: string[], chosen: string, lit: number, landed: boolean }
const randomDiscard = ref<RandomDiscard>()

// The table as the server sent it, with your unanswered moves already made, the way the server
// makes them: a card that changes zones comes untapped and turned face up, at the end of its pile.
const cards = computed(() => {
  const held = randomDiscard.value?.chosen
  const list = held
    ? (state.value?.cards ?? []).map(card => card.id === held ? { ...card, zone: 'hand' as const } : card)
    : state.value?.cards ?? []
  const pending = pendingMoves.value
  if (!pending.size) return list
  const kept: TableCard[] = []
  const moved: TableCard[] = []
  const place = (card: TableCard, move: PendingMove) => {
    // As on the table: a token lives on the battlefield or the stack, a stack entry only on the stack.
    if (move.zone === 'library' || (card.token && (card.ability ? move.zone !== 'stack' : move.zone !== 'battlefield' && move.zone !== 'stack' && move.zone !== 'highlight'))) return
    // Held up in your highlight zone: as it is, only upright.
    if (move.zone === 'highlight' && card.zone !== 'highlight') {
      moved.push({ ...card, zone: 'highlight', controller: move.controller ?? card.owner, x: undefined, y: undefined, tapped: false })
      return
    }
    if (card.zone === 'battlefield' && move.zone === 'battlefield') {
      kept.push({ ...card, controller: move.controller ?? card.controller, x: move.x, y: move.y })
      return
    }
    if (card.zone === move.zone) {
      kept.push(card)
      return
    }
    moved.push({
      ...card, zone: move.zone, controller: move.controller ?? card.owner, x: move.x, y: move.y,
      tapped: false, faceDown: move.faceDown, transformed: false, counters: undefined, pt: undefined,
      ...(move.zone === 'graveyard' || move.zone === 'exile' ? { note: undefined } : {}),
    })
  }
  for (const card of list) {
    const move = pending.get(card.id)
    if (move) place(card, move)
    else kept.push(card)
  }
  // A card taken out of your library while you search it.
  for (const card of state.value?.library ?? []) {
    const move = pending.get(card.id)
    if (move) place(card, move)
  }
  return [...kept, ...moved]
})
const players = computed(() => state.value?.players ?? [])
const you = computed(() => state.value?.you ?? '')
const self = computed(() => players.value.find(player => player.key === you.value))
// Every card back at the table shows its owner's sleeve.
const sleeveOf = provideSleeves(players)
// Fblthp on a card's back, clicked (unlock ARE YOU LOST TOO?): components/games/PlayCard draws him.
provide(FBLTHP_CLICK, (id: string) => send({ type: 'fblthp', id }))
const canPlay = computed(() => connected.value && !savingTurn.value && !finishOpen.value && Boolean(self.value && !self.value.conceded))
// Your own cards wherever they are, and anything on your battlefield.
const mine = (card: TableCard) => canHandle(card, you.value)
// What you may change: your own cards, and anything on the stack (utils/play canEdit).
const editable = (card: TableCard) => canEdit(card, you.value)
const savedTime = computed(() => state.value?.savedAt
  ? new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(state.value.savedAt)
  : '')
// Watching without a seat: everything public is shown, nothing can be changed.
const spectating = computed(() => Boolean(state.value?.spectator))
// The chat's @stakes: what this game is worth to you.
const tablePod = useTablePod()
const podKey = computed(() => self.value && !spectating.value
  ? JSON.stringify({
      you: self.value.name,
      seats: players.value.map(player => ({
        name: player.name,
        commander: player.commanderName || player.commanders.map(commander => commander.name).join(' / '),
      })),
    })
  : '')
// Only when the seats change, not with every life point.
watch(podKey, key => { tablePod.value = key ? JSON.parse(key) : null }, { immediate: true })
onBeforeUnmount(() => { tablePod.value = null })
// Opponents in turn order, starting with the player after you, so they sit around the table as seated.
const opponents = computed(() => {
  const seat = players.value.findIndex(player => player.key === you.value)
  if (seat < 0) return players.value
  return [...players.value.slice(seat + 1), ...players.value.slice(0, seat)]
})
// Turn order runs clockwise around the board: your seat (or the first player's, when watching)
// sits bottom right, the players after it continue leftwards along the lower row, then go up
// to the upper row and across it from left to right.
const clockwise = computed(() => self.value ? [self.value, ...opponents.value] : players.value)
// Up to three players your own seat keeps the lower row to itself, the full width of the board.
const lowerCount = computed(() => {
  const count = players.value.length
  if (!self.value) return Math.floor(count / 2)
  return count <= 3 ? 1 : count - Math.ceil((count - 1) / 2)
})
const lower = computed(() => clockwise.value.slice(0, lowerCount.value).reverse())
const upper = computed(() => clockwise.value.slice(lowerCount.value))
// Cards you took off the top of your library to scry or surveil, top card first.
const looking = computed(() => cards.value.filter(card => card.zone === 'look'))
// Until you keep, and while a mulligan still owes cards to the bottom, your hand is
// laid out large in the middle of the screen.
const opening = computed(() => Boolean(state.value && self.value && !self.value.conceded &&
  (!state.value.kept || state.value.bottomRemaining > 0)))
const openingNote = computed(() => {
  if (state.value?.kept) return 'Click a card, or its button, to put it on the bottom of your library.'
  const taken = self.value?.mulligans ?? 0
  const owed = Math.max(0, taken - 1)
  if (!taken) return 'Your first mulligan is free.'
  return owed ? `Keeping puts ${owed} card${owed === 1 ? '' : 's'} on the bottom of your library.` : 'Free mulligan used. Keeping puts no cards on the bottom.'
})
// With three or more players, piles sit on the outer edge of the table: the
// leftmost seat of a row keeps them on its left, every other seat on its right.
function zoneSide(row: unknown[], index: number) {
  return players.value.length >= 3 && row.length > 1 && index === 0 ? 'left' : 'right'
}
// Oldest first: each spell cascades over the one below it, the top of the stack last and fully visible.
const stack = computed(() => cards.value.filter(card => card.zone === 'stack'))
// Anyone at the table can put any spell in another place on the stack, 0 being the bottom.
function placeOnStack(card: TableCard, index: number) {
  const from = stack.value.findIndex(entry => entry.id === card.id)
  const to = Math.max(0, Math.min(index, stack.value.length - 1))
  if (from >= 0 && to !== from) act({ type: 'stackOrder', id: card.id, index: to })
}
// Where on the stack the pointer is: the number of spells whose title line starts above it.
// Each spell shows only its title line over the one beneath, about a fifth of its height.
function stackIndexAt(clientY: number, skip?: string) {
  let index = 0
  for (const el of document.querySelectorAll<HTMLElement>('.stack-rail__cards > [data-card-id]')) {
    if (el.dataset.cardId === skip) continue
    const rect = el.getBoundingClientRect()
    if (clientY > rect.top + rect.height * 0.1) index++
  }
  return index
}
const turnPlayer = computed(() => players.value.find(player => player.key === state.value?.turn))
const yourTurn = computed(() => Boolean(state.value && state.value.turn === you.value))
// Who plays after the current player, skipping anyone who conceded.
const nextPlayer = computed(() => {
  const index = players.value.findIndex(player => player.key === state.value?.turn)
  for (let offset = 1; offset <= players.value.length; offset++) {
    const player = players.value[(index + offset) % players.value.length]
    if (player && !player.conceded) return player
  }
  return undefined
})
// Every commander at the table, with art from the seat or, for older games, a visible copy of the card.
const commanders = computed(() => players.value.flatMap(player => player.commanders.map(commander => ({
  ...commander,
  owner: player.name,
  ownerKey: player.key,
  image: commander.image ?? cards.value.find(card => card.commander && card.owner === player.key && card.name === commander.name)?.image,
}))))
// The commanders that can deal this player commander damage: every one at the table, since a
// commander you no longer control can hit you too. Your own come last, after everyone else's.
function threats(player: TablePlayer) {
  return [
    ...commanders.value.filter(commander => commander.ownerKey !== player.key),
    ...commanders.value.filter(commander => commander.ownerKey === player.key),
  ]
}

function changeLife(player: TablePlayer, delta: number, ping?: LifePing) {
  act({ type: 'life', player: player.key, delta, ...(ping ? { ping } : {}) })
}
// Others cannot touch a locked life total; its player always can.
function canTouchLife(player: TablePlayer) {
  return canPlay.value && !player.conceded && (!player.lifeLocked || player.key === you.value)
}
// Ping all: every player still in the game gains or loses life. Locked while anyone still in
// the game has locked their life total, you too.
const pingLocked = computed(() => players.value.some(player => !player.conceded && player.lifeLocked))
const pingTargets = computed(() => players.value.filter(player => !player.conceded))
const canPing = computed(() => canPlay.value && !pingLocked.value && pingTargets.value.length > 0)
function pingAll(sign: 1 | -1, event: MouseEvent) {
  if (!canPing.value) return
  for (const player of pingTargets.value) changeLife(player, sign * (event.shiftKey ? 5 : 1), 'all')
}
// Ping opponents: the same for everyone but you. Locked while one of them has locked their
// life total; your own lock does not matter, your life is not touched.
const opponentTargets = computed(() => pingTargets.value.filter(player => player.key !== you.value))
const opponentsLocked = computed(() => opponentTargets.value.some(player => player.lifeLocked))
const canPingOpponents = computed(() => canPlay.value && !opponentsLocked.value && opponentTargets.value.length > 0)
function pingOpponents(sign: 1 | -1, event: MouseEvent) {
  if (!canPingOpponents.value) return
  for (const player of opponentTargets.value) changeLife(player, sign * (event.shiftKey ? 5 : 1), 'opponents')
}
function changeDamage(player: TablePlayer, commander: string, delta: number) {
  act({ type: 'damage', player: player.key, commander, delta })
}

function act(action: TableAction) {
  if (!canPlay.value) return
  message.value = ''
  if (!send({ type: 'action', action })) return
  if (action.type === 'pass') savingTurn.value = true
  else if (action.type === 'move') expectMoves([action], action)
  else if (action.type === 'moveMany') expectMoves(action.cards, action)
}

// The stack stays open while anything is on it, so no spell can be hidden from the table.
const stackLocked = computed(() => Boolean(state.value?.stackOpen) && stack.value.length > 0)
function toggleStack() {
  if (state.value && !stackLocked.value) act({ type: 'stack', open: !state.value.stackOpen })
}
// Something that uses the stack without a card, typed by name: a trigger, an ability.
const stackItemName = ref('')
function addStackItem() {
  const name = stackItemName.value.trim()
  if (!name) return
  act({ type: 'stackItem', name })
  stackItemName.value = ''
}

function openFinishForm() {
  message.value = ''
  finishOpen.value = true
}

// With other players at the table, the result waits for them to confirm it.
const finishNeedsConfirm = computed(() => !spectating.value && players.value.some(player => player.key !== you.value && player.online))

function finishGame(placements: PlayPlacement[], comment: string) {
  if (!connected.value || recording.value) return
  message.value = ''
  recording.value = send({ type: 'finish', placements, comment })
}

// Ends the game for everyone and records nothing (admins only; the server checks).
function discardGame() {
  if (!connected.value || recording.value) return
  message.value = ''
  send({ type: 'discard' })
}

// ── Conceding and coming back ───────────────────────────────────────────────

const { askConfirm } = useConfirmDialog()

async function concede() {
  if (await askConfirm({ title: 'Concede this game?', confirmLabel: 'Concede' })) act({ type: 'concede' })
}

// A conceded player cannot act, so rejoining bypasses act().
async function rejoin() {
  if (!connected.value || !self.value?.conceded) return
  const confirmed = await askConfirm({
    title: 'Rejoin the game?',
    message: 'You return with your cards where you left them.',
    confirmLabel: 'Rejoin',
  })
  // The connection may have dropped while the question was open.
  if (!confirmed || !connected.value || !self.value?.conceded) return
  message.value = ''
  send({ type: 'action', action: { type: 'unconcede' } })
}

// ── Restart vote: every connected player confirms before the game resets ────

const restartVote = computed(() => state.value?.restartVote)
const restartAsker = computed(() => players.value.find(player => player.key === restartVote.value?.by)?.name ?? 'A player')
const restartVoting = computed(() => Boolean(restartVote.value?.required.includes(you.value) && !restartVote.value.accepted.includes(you.value)))
const restartWaitingOn = computed(() => (restartVote.value?.required ?? [])
  .filter(key => !restartVote.value?.accepted.includes(key))
  .map(key => players.value.find(player => player.key === key)?.name ?? key))
function voteRestart(accept: boolean) {
  if (!connected.value || !self.value || self.value.conceded) return
  message.value = ''
  send({ type: 'action', action: { type: 'restartVote', accept } })
}

// ── Finish vote: every connected player confirms the result before it is recorded ──

const finishVote = computed(() => state.value?.finishVote)
const nameOfKey = (key: string) => displayName(players.value.find(player => player.key === key)?.name ?? '')
const finishAsker = computed(() => nameOfKey(finishVote.value?.by ?? '') || 'A player')
const finishVoting = computed(() => Boolean(finishVote.value?.required.includes(you.value) && !finishVote.value.accepted.includes(you.value)))
const finishWaitingOn = computed(() => (finishVote.value?.required ?? [])
  .filter(key => !finishVote.value?.accepted.includes(key))
  .map(nameOfKey))
// The proposed placements, best place first.
const finishStandings = computed(() => [...finishVote.value?.placements ?? []]
  .sort((a, b) => a.placement - b.placement)
  .map(result => ({ ...result, name: nameOfKey(result.key), by: result.eliminatedBy ? nameOfKey(result.eliminatedBy) : '' })))
// Conceded players confirm too: the result concerns them as much as anyone.
function voteFinish(accept: boolean) {
  if (!connected.value || !self.value) return
  message.value = ''
  send({ type: 'finishVote', accept, ...(accept ? { comment: toStoredComment(finishComment.value, playerNames.value) } : {}) })
}
// Whoever confirms may add a comment of their own; a new proposal starts with an empty one.
const { toStoredComment } = useGameComments()
const finishComment = ref('')
const playerNames = computed(() => players.value.map(player => player.name))
const commanderNames = computed(() => players.value.flatMap(player => player.commanders.map(commander => commander.name)))
watch(finishVoting, (voting) => {
  if (voting) finishComment.value = ''
})

// ── Table settings ──────────────────────────────────────────────────────────

// Settings and the controls list share one drawer on the right, over the battlefields.
type SidePanel = 'settings' | 'controls'
// Opened by Settings in the top bar; Controls is the drawer's second tab.
const sidePanel = ref<SidePanel | null>(null)
// Any press outside the drawer closes it: the top bar, popups, the board. A press on the
// board lands on the scrim, so it closes the drawer without also acting on a card.
function closeSideOutside(event: PointerEvent) {
  if (!(event.target as HTMLElement | null)?.closest?.('[data-side-panel], [data-side-toggle], .side-scrim')) sidePanel.value = null
}
watch(sidePanel, (open, was) => {
  if (open && !was) window.addEventListener('pointerdown', closeSideOutside, { capture: true })
  if (!open) window.removeEventListener('pointerdown', closeSideOutside, { capture: true })
})
onBeforeUnmount(() => window.removeEventListener('pointerdown', closeSideOutside, { capture: true }))

// The controls list, by topic. Each row names its keys or mouse actions (alternatives,
// "+" for a combination) and what they do.
type ControlRow = { keys: string[], text: string }
const CONTROL_GROUPS: { title: string, rows: ControlRow[] }[] = [
  {
    title: 'Cards',
    rows: [
      { keys: ['Click', 'Right-click'], text: 'Open a card\'s actions' },
      { keys: ['Alt'], text: 'Inspect the hovered card' },
      { keys: ['Drag'], text: 'Move cards between zones and seats' },
      { keys: ['T'], text: 'Tap or untap the hovered card' },
      { keys: ['F'], text: 'Flip the hovered card face down · in your hand, show its back' },
      { keys: ['Shift+F'], text: 'Transform the hovered card' },
      { keys: ['G'], text: 'Put the hovered card into the graveyard · with cards selected, all of them' },
      { keys: ['J'], text: 'Exile the hovered card · with cards selected, all of them' },
      { keys: ['H'], text: 'Highlight the hovered card: it floats large over your battlefield for everyone to see · over your library, its top card · on a highlighted card, put it back where it was' },
      { keys: ['Drag'], text: 'Drop a card in the middle of the table to highlight it · drag a highlighted card to any zone' },
      { keys: ['+'], text: 'Click the + on a hovered card\'s right edge to create its token' },
      { keys: ['Ctrl+C'], text: 'Copy the hovered card' },
      { keys: ['Ctrl+V'], text: 'Put a copy on your battlefield' },
      { keys: ['Del'], text: 'Delete the hovered token' },
      { keys: ['A'], text: 'Attack: on your creature (or a selection), then click another player\'s battlefield · on an attacker, take it out of combat' },
      { keys: ['Shift+A'], text: 'Take all your attackers out of combat (passing the turn does too)' },
      { keys: ['Click'], text: 'On an attack\'s total: hide the damage numbers · on an arrow: show them again' },
    ],
  },
  {
    title: 'Battlefield',
    rows: [
      { keys: ['Left-drag'], text: 'On empty battlefield: select the cards inside' },
      { keys: ['Shift+Click', 'Ctrl+Click'], text: 'Add one card to the selection' },
      { keys: ['Ctrl+A'], text: 'Select all your cards' },
      { keys: ['Drag'], text: 'A selected card moves the whole selection' },
      { keys: ['Shift+S'], text: 'Sort your battlefield by kind, copies stacked when room runs short · only the selection, when cards are selected' },
      { keys: ['U'], text: 'Untap all your cards' },
      { keys: ['Esc'], text: 'Clear the selection, close menus, cancel an area' },
    ],
  },
  {
    title: 'Hand, library & piles',
    rows: [
      { keys: ['D'], text: 'Draw a card' },
      { keys: ['Drag'], text: 'Drag your library to move its top card · drag within your hand to reorder it' },
      { keys: ['Click'], text: 'On a graveyard, exile or your library: list it in order' },
      { keys: ['Right-click'], text: 'On your library: shuffle, scry, surveil or search for a basic land' },
      { keys: ['Hold'], text: 'Hold the left button on your graveyard or exile to select the whole pile' },
      { keys: ['Right-click', '⋯'], text: 'On your hand: discard at random or show it to a player' },
      { keys: ['Wheel'], text: 'Over your hand: larger or smaller cards' },
      { keys: ['Middle-click'], text: 'On your hand: back to the usual size' },
    ],
  },
  {
    title: 'Life',
    rows: [
      { keys: ['Shift+Click'], text: 'On life ±: change it by 5' },
      { keys: ['Click', 'Right-click'], text: 'On a life total, in the table bar or on a seat: −1 or +1 life (Shift: 5)' },
      { keys: ['Click', 'Right-click'], text: 'On a commander under a life total: +1 or −1 commander damage' },
    ],
  },
  {
    title: 'Table & view',
    rows: [
      { keys: ['Wheel', 'Pinch'], text: 'Zoom the table' },
      { keys: ['Right-drag', 'Middle-drag'], text: 'Move the table (one finger on a touch screen)' },
      { keys: ['← ↑ → ↓'], text: 'Move the camera while held (Shift: faster)' },
      { keys: ['0'], text: 'Fit the whole table on screen' },
      { keys: ['C'], text: 'Centre the table, every portrait just on screen' },
      { keys: ['P'], text: 'Pass the turn (on your turn, when Pass turn can be clicked)' },
      { keys: ['Middle-click'], text: 'Ping the spot under your pointer for everyone' },
      { keys: ['Drag'], text: 'Area (at the left edge), then drag on your battlefield to mark it' },
      { keys: ['Drag'], text: 'Draw (at the left edge), then drag on any battlefield: lines lie under the cards' },
      { keys: ['Drag'], text: 'Move a popup by its title' },
    ],
  },
  {
    title: 'Players & chat',
    rows: [
      { keys: ['Enter'], text: 'Open the chat' },
      { keys: ['E'], text: 'Emotes, then 1–9 to send one' },
      { keys: ['Right-click'], text: 'On another player\'s name or portrait: chat with them or aim an emote at them' },
      { keys: ['Drag'], text: 'A chat\'s portrait or name out of the chat window: that chat in a window of its own · its padlock locks it onto the table or the screen' },
    ],
  },
]
const MOUSE_INPUT = /click|drag|wheel|hold|pinch/i
// "Shift+Click" → Shift, Click; a lone "+" stays one key.
const comboParts = (combo: string) => combo.split(/(?<=.)\+(?=.)/)
// Personal view settings live in this browser only; other players keep their own.
const felt = ref<TableFelt>('green')
const showMats = ref(true)
// Cards across the table face their owners, upside down to you, as when you play in paper.
const turnOpponents = ref(false)
// The grid your own cards snap to when you move them, in parts of a card (0: none).
const snapGrid = ref<SnapGrid>(0)
// How your piles lie: straight down or fanned out to the right.
const stackStyle = ref<StackStyle>('straight')
// How far each card of a pile lies from the one beneath, in parts of a card's width and height.
const STACK_STEPS: Record<StackStyle, { x: number, y: number }> = { straight: { x: 0, y: 0.16 }, fanned: { x: 0.07, y: 0.11 } }
// Sound effects: on unless you turn them off, at the volume you set.
const sounds = ref(true)
const soundVolume = ref(0.6)
// The soundtrack, once there is one: on unless you turn it off, at its own volume.
const music = ref(true)
const musicVolume = ref(0.4)
// The others' emotes and pings: shown unless you hide them.
const showEmotes = ref(true)
// The HUD fades after a while without input (on unless you turn it off), your hand too unless
// you keep it, after the seconds you set.
const hudFade = ref(true)
const hudFadeHand = ref(true)
const hudFadeSeconds = ref(HUD_FADE_DEFAULT_S)
const VIEW_KEY = TABLE_VIEW_KEY
onMounted(() => {
  try {
    const saved = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}')
    if (TABLE_FELTS.includes(saved.felt)) felt.value = saved.felt
    if (typeof saved.showMats === 'boolean') showMats.value = saved.showMats
    if (typeof saved.turnOpponents === 'boolean') turnOpponents.value = saved.turnOpponents
    if (SNAP_GRIDS.includes(saved.snapGrid)) snapGrid.value = saved.snapGrid
    if (STACK_STYLES.includes(saved.stackStyle)) stackStyle.value = saved.stackStyle
    if (typeof saved.sounds === 'boolean') sounds.value = saved.sounds
    if (typeof saved.soundVolume === 'number' && saved.soundVolume >= 0 && saved.soundVolume <= 1) soundVolume.value = saved.soundVolume
    if (typeof saved.music === 'boolean') music.value = saved.music
    if (typeof saved.emotes === 'boolean') showEmotes.value = saved.emotes
    if (typeof saved.musicVolume === 'number' && saved.musicVolume >= 0 && saved.musicVolume <= 1) musicVolume.value = saved.musicVolume
    if (typeof saved.hudFade === 'boolean') hudFade.value = saved.hudFade
    if (typeof saved.hudFadeHand === 'boolean') hudFadeHand.value = saved.hudFadeHand
    if (Number.isInteger(saved.hudFadeSeconds) && saved.hudFadeSeconds >= HUD_FADE_MIN_S && saved.hudFadeSeconds <= HUD_FADE_MAX_S) hudFadeSeconds.value = saved.hudFadeSeconds
  } catch {
    // Unreadable settings fall back to the defaults.
  }
})
watch([felt, showMats, turnOpponents, sounds, soundVolume, music, musicVolume, showEmotes, snapGrid, stackStyle, hudFade, hudFadeHand, hudFadeSeconds], () => {
  localStorage.setItem(VIEW_KEY, JSON.stringify({
    felt: felt.value, showMats: showMats.value, turnOpponents: turnOpponents.value, sounds: sounds.value, soundVolume: soundVolume.value,
    music: music.value, musicVolume: musicVolume.value, emotes: showEmotes.value, snapGrid: snapGrid.value,
    stackStyle: stackStyle.value, hudFade: hudFade.value, hudFadeHand: hudFadeHand.value, hudFadeSeconds: hudFadeSeconds.value,
  }))
})
// Your own mat always shows; other players' only while you want to see them.
function playmatOf(player: TablePlayer) {
  return player.key === you.value || showMats.value ? player.playmat : undefined
}
function savePlaymat(url: string) {
  message.value = ''
  send({ type: 'playmat', url })
}
function saveSleeve(sleeve: TableSleeve | null) {
  message.value = ''
  send({ type: 'sleeve', sleeve })
}
function saveTapLeft(left: boolean) {
  message.value = ''
  send({ type: 'tap', left })
}
function saveAutoLands(auto: boolean) {
  message.value = ''
  // Turned off, your lands stay where the row put them instead of jumping to older places.
  const size = auto ? undefined : fieldCardSize(you.value)
  if (size) {
    const row = landRow(you.value)
    const slots = landSlots(row.length, size.w, size.h, landBottom(you.value))
    moveCards(row.flatMap((card, index) => mine(card) ? [{ id: card.id, x: roundPercent(slots[index]!.x), y: roundPercent(slots[index]!.y) }] : []), 'battlefield', { controller: you.value })
  }
  send({ type: 'lands', manual: !auto })
}

// Rolls and seat changes pop up for everyone at the table, then fade.
const toasts = ref<TableEvent[]>([])
let seenEvents: Set<string> | undefined
function showToast(event: TableEvent) {
  toasts.value = [...toasts.value.slice(-2), event]
  setTimeout(() => { toasts.value = toasts.value.filter(entry => entry.id !== event.id) }, 7000)
}
watch(() => state.value?.events, (events) => {
  if (!events) return
  const fresh = seenEvents ? events.filter(event => !seenEvents!.has(event.id)) : []
  seenEvents = new Set(events.map(event => event.id))
  // While your hand is picking a card at random, the toast naming it waits for the light to stop.
  for (const event of fresh) {
    if (randomDiscard.value) heldToasts.push(event)
    else showToast(event)
  }
})
let heldToasts: TableEvent[] = []
// A short note only you see, such as "Copied".
let noteId = 0
function notify(text: string) {
  showToast({ id: `local-${++noteId}`, at: Date.now(), by: '', text })
}

// ── Sound effects ───────────────────────────────────────────────────────────

const sound = useTableSounds({ enabled: sounds, volume: soundVolume })
// Each change is worked out from the table before and after it, so everyone hears what
// anyone does. Opening or reloading the table plays nothing.
// - A library getting smaller while that player's hand grows is a draw.
// - A library getting smaller while none of its cards turn up anywhere you can see, and the
//   hand does not grow, is a scry or surveil: those cards sit in their owner's scry zone.
// - A library's shuffle count going up is a shuffle.
// - A card arriving in a graveyard moans, from wherever it came.
// - A commander leaving the command zone for the stack or the battlefield is a summoning.
// - A permanent put onto the battlefield from a hand, or resolving from the stack, flicks.
//   Other players' hands are hidden, so their card counts as from their hand when it was not
//   on the table before and their hand just got smaller.
// - Cards of players listed in TEARING_PLAYERS tear instead, whenever they are put down or moved.
type Piles = { library: number, hand: number, shuffles: number, life: number }
type Spot = { zone: PlayZone, x?: number, y?: number }
let piles: Map<string, Piles> | undefined
let spots: Map<string, Spot> | undefined
const NOT_PERMANENT = /\b(Instant|Sorcery)\b/
// Players whose cards tear, by lowercase name. Off for now; Moritz was the first: 'moritz'.
const TEARING_PLAYERS = new Set<string>()
const tears = (key: string) => {
  const player = players.value.find(entry => entry.key === key)
  return [key, player?.name, displayName(player?.name)].some(name => Boolean(name) && TEARING_PLAYERS.has(String(name).trim().toLowerCase()))
}
watch(state, (view) => {
  const now = new Map((view?.players ?? []).map(player => [player.key, {
    library: player.libraryCount, hand: player.handCount, shuffles: player.shuffles ?? 0, life: player.life,
  }]))
  const nowSpots = new Map((view?.cards ?? []).map(card => [card.id, { zone: card.zone, x: card.x, y: card.y }]))
  const before = piles
  const spotsBefore = spots
  piles = view ? now : undefined
  spots = view ? nowSpots : undefined
  if (!before || !spotsBefore || !view) return

  let buried = false
  let summoned = false
  let torn = false
  let flickedYours = false
  let flickedTheirs = false
  // Cards of each player that came into view outside a scry zone this time.
  const surfaced = new Map<string, number>()
  for (const card of view.cards) {
    const was = spotsBefore.get(card.id)
    if (!was && card.zone !== 'look') surfaced.set(card.owner, (surfaced.get(card.owner) ?? 0) + 1)
    const moved = was && was.zone === card.zone && card.zone === 'battlefield' && (was.x !== card.x || was.y !== card.y)
    if (was?.zone === card.zone && !moved) continue
    const tearing = tears(card.controller) || tears(card.owner)
    if (card.zone === 'graveyard') buried = true
    if (card.commander && was?.zone === 'command' && (card.zone === 'battlefield' || card.zone === 'stack')) summoned = true
    const handShrank = (now.get(card.owner)?.hand ?? 0) < (before.get(card.owner)?.hand ?? 0)
    const putDown = card.zone === 'battlefield' && !card.commander && !NOT_PERMANENT.test(card.typeLine ?? '') &&
      (was?.zone === 'hand' || was?.zone === 'stack' || (!was && handShrank))
    if (tearing && (putDown || (was && was.zone !== 'library'))) torn = true
    else if (putDown && card.owner === you.value) flickedYours = true
    else if (putDown) flickedTheirs = true
  }

  let shuffled = false
  let drawn = 0
  let yoursDrawn = false
  let looked = false
  for (const [key, pile] of now) {
    const old = before.get(key)
    if (!old) continue
    if (pile.shuffles !== old.shuffles) shuffled = true
    const fromLibrary = old.library - pile.library
    const count = Math.min(fromLibrary, pile.hand - old.hand)
    if (count > 0) {
      drawn = Math.max(drawn, count)
      if (key === you.value) yoursDrawn = true
    }
    if (fromLibrary > 0 && pile.hand <= old.hand && (surfaced.get(key) ?? 0) < fromLibrary) looked = true
    if (pile.life !== old.life) lifeChanged(key, pile.life - old.life)
  }

  if (shuffled) sound.shuffle()
  if (drawn) sound.draw(drawn, !yoursDrawn)
  if (looked) sound.zoom()
  if (buried) sound.graveyard()
  if (summoned) sound.summon()
  if (torn) sound.tear()
  else if (flickedYours || flickedTheirs) sound.flick(!flickedYours)
})

// Life changes add up while someone keeps clicking; the sound comes once they stop,
// a wound for a net loss and healing for a net gain.
const LIFE_SETTLE_MS = 350
const lifeChanges = new Map<string, { total: number, timer: ReturnType<typeof setTimeout> }>()
function lifeChanged(player: string, change: number) {
  const pending = lifeChanges.get(player)
  clearTimeout(pending?.timer)
  const total = (pending?.total ?? 0) + change
  lifeChanges.set(player, {
    total,
    timer: setTimeout(() => {
      lifeChanges.delete(player)
      if (total < 0) sound.wound(-total)
      else if (total > 0) sound.heal(total)
    }, LIFE_SETTLE_MS),
  })
}
onBeforeUnmount(() => {
  for (const pending of lifeChanges.values()) clearTimeout(pending.timer)
})
// Moving the volume slider plays a swoosh at the new volume.
watch(soundVolume, () => sound.draw())

// ── Fight intro ─────────────────────────────────────────────────────────────

// Shown once, when you first arrive at a fresh game: turn 1, nobody's hand kept by you, no
// mulligan taken. This browser remembers it played, so a reload goes straight to the table.
const INTRO_KEY = `lcl-intro:${String(route.params.id)}`
const introFighters = ref<IntroFighter[]>()
const introVolume = computed(() => (sounds.value ? soundVolume.value : 0))
let introChecked = false
watch(state, (view) => {
  if (introChecked || !view) return
  introChecked = true
  const seat = view.players.find(player => player.key === view.you)
  if (view.spectator || !seat || seat.conceded || view.kept || seat.mulligans || view.turnNumber !== 1 || view.players.length < 2) return
  try {
    if (localStorage.getItem(INTRO_KEY)) return
    localStorage.setItem(INTRO_KEY, String(Date.now()))
  } catch {
    // Storage blocked: the intro still plays, maybe again after a reload.
  }
  // Seat order, starting with the player who goes first.
  const first = Math.max(0, view.players.findIndex(player => player.key === view.turn))
  introFighters.value = [...view.players.slice(first), ...view.players.slice(0, first)].map(player => ({
    key: player.key,
    name: displayName(player.name) || player.name,
    you: player.key === view.you,
    commanders: commanders.value.filter(commander => commander.ownerKey === player.key).map(({ name, image }) => ({ name, image })),
  }))
})

// ── Turn announcement ───────────────────────────────────────────────────────

// A new turn, announced in the middle of the screen. Everyone else sees it for a second;
// the player now on turn keeps it, after that second, until they click, press a key or
// move the mouse, so it is still there when they come back to the table.
// The banner is in the colour of the player now on turn (their pointer's), and for that second a
// faint wash of it lies over the whole screen. On your own turn a flame in your colour also runs
// once round the edge of the screen, as round your seat.
const TURN_BANNER_MS = 1000
const turnBanner = ref<{ id: number, name: string, number: number, yours: boolean, color: string }>()
const turnWash = ref<{ id: number, color: string, yours: boolean }>()
// The flame's lap round the screen (the styles' turn-flame animation takes as long).
const TURN_FLAME_MS = 2000
let turnWashTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(turnWashTimer))
let turnBannerId = 0
let turnBannerTimer: ReturnType<typeof setTimeout> | undefined
let turnBannerSince = 0
const TURN_BANNER_EVENTS = ['pointerdown', 'mousemove', 'keydown'] as const

function hideTurnBanner() {
  clearTimeout(turnBannerTimer)
  for (const type of TURN_BANNER_EVENTS) window.removeEventListener(type, dismissTurnBanner, true)
  turnBanner.value = undefined
}
function dismissTurnBanner() {
  if (Date.now() - turnBannerSince >= TURN_BANNER_MS) hideTurnBanner()
}
function showTurnBanner() {
  hideTurnBanner()
  const yours = yourTurn.value && !spectating.value
  const color = playerColor(players.value, state.value?.turn)
  turnBanner.value = { id: ++turnBannerId, name: displayName(turnPlayer.value?.name) || '—', number: state.value?.turnNumber ?? 0, yours, color }
  clearTimeout(turnWashTimer)
  turnWash.value = { id: turnBannerId, color, yours }
  turnWashTimer = setTimeout(() => { turnWash.value = undefined }, yours ? TURN_FLAME_MS : TURN_BANNER_MS)
  turnBannerSince = Date.now()
  if (yours) for (const type of TURN_BANNER_EVENTS) window.addEventListener(type, dismissTurnBanner, { capture: true, passive: true })
  else turnBannerTimer = setTimeout(hideTurnBanner, TURN_BANNER_MS)
}
// ── End step ────────────────────────────────────────────────────────────────

// Someone ends their turn: everyone else is asked for a few seconds whether they act in the
// end step. The server keeps the time; whoever responds holds the turn until they are done.
const endStep = computed(() => state.value?.endStep)
const endStepAsking = ref(false)
const endStepLeftMs = ref(0)
let endStepSince = 0
let endStepTimer: ReturnType<typeof setTimeout> | undefined
// A click meant for the table, made just as the question appears, does not answer it.
const END_STEP_GUARD_MS = 250

const askedAboutEndStep = computed(() => {
  const step = endStep.value
  return Boolean(step?.open && step.leftMs > 0 && step.asked.includes(you.value) && !step.answered.includes(you.value)
    && self.value && !self.value.conceded)
})
watch(askedAboutEndStep, (asked) => {
  clearTimeout(endStepTimer)
  endStepAsking.value = asked
  if (!asked) return
  endStepSince = Date.now()
  endStepLeftMs.value = endStep.value!.leftMs
  sound.turn(false)
  // Gone in time even when the server's word is late.
  endStepTimer = setTimeout(() => (endStepAsking.value = false), endStepLeftMs.value)
})
onBeforeUnmount(() => clearTimeout(endStepTimer))

function answerEndStep(respond: boolean) {
  if (!connected.value || (endStepAsking.value && Date.now() - endStepSince < END_STEP_GUARD_MS)) return
  if (send({ type: 'action', action: { type: 'endStep', respond } })) endStepAsking.value = false
}

const endStepResponders = computed(() => (endStep.value?.responding ?? []).filter(key => key !== you.value).map(nameOfKey))
const youRespond = computed(() => Boolean(endStep.value?.responding.includes(you.value)))
// The question is over and someone is responding.
const endStepHeld = computed(() => Boolean(endStep.value && !endStep.value.open && endStep.value.responding.length))
const passLabel = computed(() => {
  if (savingTurn.value) return 'Saving…'
  if (!yourTurn.value) return 'Waiting'
  if (endStep.value?.open) return 'End step…'
  return endStepHeld.value ? 'Pass anyway' : 'Pass turn'
})

// ── Trigger reminders ───────────────────────────────────────────────────────

// Face-up permanents on your battlefield that trigger at the beginning of a step or phase of
// your turn make your board flash "… trigger?" until you click, press a key or scroll. Moving
// the mouse alone does not count, so it is not missed. The table does not follow the phases,
// so the reminders come at the two moments it knows: when the turn passes to you (upkeep to
// beginning of combat) and when you first press Pass turn (second main phase and end step):
// that press only shows the reminder, the next one passes.
// Delayed triggers ("at the beginning of the next end step") and triggers in other players'
// turns ("each opponent's upkeep") are left out.
const TRIGGER_PHASES = [
  { label: 'Upkeep', late: false, pattern: /\bat the beginning of (?:your|each(?: player's)?) upkeep\b/i },
  { label: 'Draw step', late: false, pattern: /\bat the beginning of (?:your|each(?: player's)?) draw step\b/i },
  { label: 'First main phase', late: false, pattern: /\bat the beginning of (?:(?:your|each(?: player's)?) (?:first|precombat) main phase|each of your main phases)\b/i },
  { label: 'Combat', late: false, pattern: /\bat the beginning of (?:combat on your turn|each combat)\b/i },
  { label: 'Second main phase', late: true, pattern: /\bat the beginning of (?:(?:your|each(?: player's)?) (?:second|postcombat) main phase|each of your main phases)\b/i },
  { label: 'End step', late: true, pattern: /\bat the beginning of (?:your|each(?: player's)?|the) end step\b/i },
] as const
const TRIGGER_GRACE_MS = 400
const TRIGGER_EVENTS = ['pointerdown', 'keydown', 'wheel'] as const
type TriggerReminder = { title: string, lines: string[] }
const triggerReminder = ref<TriggerReminder>()
let triggerSince = 0
// The turn whose Pass turn press has already shown the late reminder.
let lateRemindedTurn = ''

function hideTriggerReminder() {
  for (const type of TRIGGER_EVENTS) window.removeEventListener(type, dismissTriggerReminder, true)
  triggerReminder.value = undefined
}
function dismissTriggerReminder() {
  if (Date.now() - triggerSince >= TRIGGER_GRACE_MS) hideTriggerReminder()
}
// One phase: "Upkeep trigger?" over the cards' names. Several: "Triggers?" over a line each.
function triggerReminderFor(late: boolean): TriggerReminder | undefined {
  if (!yourTurn.value || spectating.value || self.value?.conceded) return undefined
  const yours = cards.value.filter(card => card.zone === 'battlefield' && card.controller === you.value && !card.faceDown && card.text)
  const phases = TRIGGER_PHASES.filter(phase => phase.late === late)
    .map(phase => ({ label: phase.label, names: [...new Set(yours.filter(card => phase.pattern.test(card.text!)).map(card => card.name || 'A permanent'))] }))
    .filter(phase => phase.names.length)
  if (!phases.length) return undefined
  if (phases.length === 1) return { title: `${phases[0]!.label} trigger?`, lines: [phases[0]!.names.join(' · ')] }
  return { title: 'Triggers?', lines: phases.map(phase => `${phase.label}: ${phase.names.join(' · ')}`) }
}
function showTriggerReminder(late: boolean) {
  hideTriggerReminder()
  const reminder = triggerReminderFor(late)
  if (!reminder) return false
  triggerReminder.value = reminder
  triggerSince = Date.now()
  for (const type of TRIGGER_EVENTS) window.addEventListener(type, dismissTriggerReminder, { capture: true, passive: true })
  return true
}

// Pass turn, from the button or P. The first press in a turn with second-main or end-step
// triggers shows their reminder instead.
function passTurn() {
  const turn = state.value ? `${state.value.turnNumber}:${state.value.turn}` : ''
  if (turn && lateRemindedTurn !== turn) {
    lateRemindedTurn = turn
    if (showTriggerReminder(true)) return
  }
  act({ type: 'pass' })
}

// Only a change while you are at the table: opening or reloading it announces nothing.
watch(() => state.value && `${state.value.turnNumber}:${state.value.turn}`, (turn, previous) => {
  if (!turn || !previous || turn === previous) return
  showTurnBanner()
  showTriggerReminder(false)
  sound.turn(yourTurn.value && !spectating.value)
})
onBeforeUnmount(hideTurnBanner)
onBeforeUnmount(hideTriggerReminder)

// ── Game log ────────────────────────────────────────────────────────────────

const logOpen = ref(false)
// Log lines opened out to show the cards they count, by id.
const logDetailsOpen = reactive(new Set<string>())
function toggleLogDetails(id: string) {
  if (logDetailsOpen.has(id)) logDetailsOpen.delete(id)
  else logDetailsOpen.add(id)
}
// One line of a log window. The server writes names into the log; show display names instead,
// but keep its own (name, turnName) for filtering. The same line by the same player several
// times in a row shows once, with how often: "created a copy of Kithkin ×17". It keeps the
// newest line's id and time, so the log still follows it.
type LogLine = TableLogEntry & { repeat: number, same: string, name: string, turnName?: string }
function logLines(entries: TableLogEntry[]) {
  const lines: LogLine[] = []
  for (const entry of entries) {
    const same = entry.kind === 'turn' ? '' : JSON.stringify([entry.by, entry.kind, entry.active, entry.ping, entry.parts, entry.details])
    const last = lines.at(-1)
    if (same && last?.same === same) {
      Object.assign(last, { id: entry.id, at: entry.at, repeat: last.repeat + 1 })
      continue
    }
    lines.push({
      ...entry,
      name: entry.by,
      turnName: entry.turn,
      by: withKnownDisplayNames(entry.by),
      turn: entry.turn && withKnownDisplayNames(entry.turn),
      parts: entry.parts.map(part => (typeof part === 'string' ? withKnownDisplayNames(part) : part)),
      details: entry.details?.map(item => item.map(part => (typeof part === 'string' ? withKnownDisplayNames(part) : part))),
      repeat: 1,
      same,
    })
  }
  return lines
}
// Only the lines by these players (names as the server writes them); none chosen shows everyone.
// A turn band stays when it is by or for one of them, or when one of their lines falls in that turn.
function filterLog(entries: TableLogEntry[], names: string[]) {
  if (!names.length) return entries
  const chosen = new Set(names)
  const kept: TableLogEntry[] = []
  let inTurn = false
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = entries[index]!
    if (entry.kind === 'turn') {
      if (inTurn || chosen.has(entry.by) || (entry.turn && chosen.has(entry.turn))) kept.push(entry)
      inTurn = false
    }
    else if (chosen.has(entry.by)) {
      kept.push(entry)
      inTurn = true
    }
  }
  return kept.reverse()
}

// A log window: the game log itself (id 'log'), or a temporary one, dragged out of a log by a
// player's name (id 'log-…'), which stays, reloads included, until its × closes it for good.
// filter: whose lines it shows. lock: on the table, where it zooms and pans with it (x and y
// its corner in table pixels, scale how big it lies there: the size it had on screen when it
// was locked), or in place on the screen.
type LogLock = { on: 'table', x: number, y: number, scale: number } | { on: 'screen' }
type LogWindow = { id: string, filter: string[], lock?: LogLock }
// What locks like a log: a log window, or a chat in a window of its own.
type Lockable = { id: string, lock?: LogLock }
const mainLog = reactive<LogWindow>({ id: 'log', filter: [] })
const tempLogs = ref<LogWindow[]>([])
const logWindows = computed(() => (logOpen.value ? [mainLog, ...tempLogs.value] : tempLogs.value))
const fullLog = computed(() => logLines(state.value?.log ?? []))
const logViews = computed(() => new Map(logWindows.value.map(win =>
  [win.id, win.filter.length ? logLines(filterLog(state.value?.log ?? [], win.filter)) : fullLog.value])))
const linesOf = (win: LogWindow) => logViews.value.get(win.id) ?? []
const filterLabel = (win: LogWindow) => win.filter.length === 1 ? displayName(win.filter[0]!) : win.filter.length ? `${win.filter.length} players` : 'Everyone'
// Every player ticked is the same as no filter. Not before the players are known: a saved
// window's filter would go.
watch([() => logWindows.value.map(win => win.filter.length), () => players.value.length], () => {
  if (!players.value.length) return
  for (const win of logWindows.value) {
    if (win.filter.length && players.value.every(player => win.filter.includes(player.name))) win.filter = []
  }
})
function showEveryone(win: LogWindow, event: Event) {
  (event.target as HTMLInputElement).checked = true
  win.filter = []
}
// Which windows have their player choice open, and which lie whole over the table.
const logFilterOpen = reactive(new Set<string>())
const logOverTable = reactive(new Set<string>())
function toggleLogFilter(win: LogWindow) {
  if (logFilterOpen.has(win.id)) logFilterOpen.delete(win.id)
  else logFilterOpen.add(win.id)
}
// A turn line marks the player whose turn it starts, wherever their name is written in it.
function turnPieces(text: string, name?: string) {
  if (!name || !text.includes(name)) return [{ text, mark: false }]
  return text.split(name).flatMap((piece, index) => index ? [{ text: name, mark: true }, { text: piece, mark: false }] : [{ text: piece, mark: false }])
}
// The card under the pointer in a log, shown beside it.
const logCard = ref<Exclude<LogPart, string>>()
const logTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })

// Each open window's panel and list of lines, by its id. A window opens at its newest line.
const logPanels = new Map<string, HTMLElement>()
const logLists = new Map<string, HTMLElement>()
const seenLogParts = new WeakSet<HTMLElement>()
function setLogPanel(id: string, element: unknown) {
  if (!(element instanceof HTMLElement)) return void logPanels.delete(id)
  logPanels.set(id, element)
  if (seenLogParts.has(element)) return
  seenLogParts.add(element)
  void nextTick(() => measureLogOverTable(id))
}
function setLogList(id: string, element: unknown) {
  if (!(element instanceof HTMLElement)) return void logLists.delete(id)
  logLists.set(id, element)
  if (seenLogParts.has(element)) return
  seenLogParts.add(element)
  void nextTick(() => { element.scrollTop = element.scrollHeight })
}
// A new line: the windows still at their bottom follow it.
watch([() => fullLog.value.at(-1)?.id, () => fullLog.value.at(-1)?.parts], async () => {
  const following = [...logLists].filter(([, list]) => list.scrollHeight - list.scrollTop - list.clientHeight < 40).map(([id]) => id)
  await nextTick()
  for (const id of following) {
    const list = logLists.get(id)
    if (list) list.scrollTop = list.scrollHeight
  }
})
// Another filter: that window starts again from its newest line.
watch(() => logWindows.value.map(win => `${win.id}:${win.filter.join('|')}`), async (now, before) => {
  const changed = now.filter(key => !before?.includes(key)).map(key => key.slice(0, key.indexOf(':')))
  await nextTick()
  for (const id of changed) {
    const list = logLists.get(id)
    if (list) list.scrollTop = list.scrollHeight
  }
})
watch(logOpen, (open) => {
  if (open) return
  logFilterOpen.delete(mainLog.id)
  logCard.value = undefined
})

// The game log's lock is kept for the next visit; the temporary windows are kept per table.
const LOG_LOCK_KEY = 'lcl-log-lock'
const LOG_WINDOWS_KEY = 'lcl-log-windows'
const LOG_WINDOW_TABLES = 20
function readLogLock(saved: unknown): LogLock | undefined {
  const lock = saved as Partial<{ on: string, x: number, y: number, scale: number }> | null
  if (lock?.on === 'screen') return { on: 'screen' }
  if (lock?.on === 'table' && [lock.x, lock.y, lock.scale].every(Number.isFinite) && lock.scale! > 0) return { on: 'table', x: lock!.x!, y: lock!.y!, scale: lock!.scale! }
}
function readLogWindows(): Record<string, LogWindow[]> {
  try {
    const saved = JSON.parse(localStorage.getItem(LOG_WINDOWS_KEY) ?? '{}')
    return saved && typeof saved === 'object' ? saved : {}
  }
  catch {
    return {}
  }
}
onMounted(() => {
  try {
    mainLog.lock = readLogLock(JSON.parse(localStorage.getItem(LOG_LOCK_KEY) ?? 'null'))
  }
  catch { /* nothing saved, or storage blocked: the log starts unlocked */ }
  const saved = readLogWindows()[String(route.params.id)]
  if (Array.isArray(saved)) {
    tempLogs.value = saved
      .filter(win => typeof win?.id === 'string' && win.id.startsWith('log-') && Array.isArray(win.filter))
      .map(win => ({ id: win.id, filter: win.filter.filter(name => typeof name === 'string'), lock: readLogLock(win.lock) }))
  }
})
watch(() => mainLog.lock, (lock) => {
  try {
    if (lock) localStorage.setItem(LOG_LOCK_KEY, JSON.stringify(lock))
    else localStorage.removeItem(LOG_LOCK_KEY)
  }
  catch { /* storage blocked: the lock still holds until the page reloads */ }
}, { deep: true })
watch(tempLogs, (windows) => {
  const table = String(route.params.id)
  const all = readLogWindows()
  delete all[table]
  if (windows.length) all[table] = windows
  // Only the latest tables: an old table's windows go once enough newer ones came.
  const tables = Object.keys(all)
  for (const old of tables.slice(0, Math.max(0, tables.length - LOG_WINDOW_TABLES))) delete all[old]
  try {
    if (Object.keys(all).length) localStorage.setItem(LOG_WINDOWS_KEY, JSON.stringify(all))
    else localStorage.removeItem(LOG_WINDOWS_KEY)
  }
  catch { /* storage blocked: the windows stay until the page reloads */ }
}, { deep: true })

function measureLogOverTable(id: string) {
  const panel = logPanels.get(id)?.getBoundingClientRect()
  const board = viewport.value?.getBoundingClientRect()
  const over = Boolean(panel?.width && board && panel.left >= board.left - 2 && panel.top >= board.top - 2
    && panel.right <= board.right + 2 && panel.bottom <= board.bottom + 2)
  if (over) logOverTable.add(id)
  else logOverTable.delete(id)
  return over
}
const measureAllLogs = () => logPanels.forEach((_, id) => measureLogOverTable(id))
onMounted(() => window.addEventListener('resize', measureAllLogs))
onBeforeUnmount(() => window.removeEventListener('resize', measureAllLogs))
function logLockTitle(win: Lockable) {
  if (win.lock?.on === 'table') return 'Locked onto the table: it zooms and moves with it. Click to unlock.'
  if (win.lock) return 'Locked in place on the screen. Click to unlock.'
  return logOverTable.has(win.id) ? 'Lock onto the table: it zooms and moves with it' : 'Lock in place on the screen (over the table, it locks onto the table)'
}
// What scrolls in a window: a log's lines, or a chat's messages.
const scrollerOf = (id: string) => logLists.get(id) ?? logPanels.get(id)?.querySelector<HTMLElement>('[role="log"]') ?? undefined
// Moving a log between the screen and the table moves it in the page, which loses its scroll.
async function keepLogScroll(id: string, change: () => void) {
  const top = scrollerOf(id)?.scrollTop
  change()
  await nextTick()
  const list = scrollerOf(id)
  if (list && top !== undefined) list.scrollTop = top
}
// Over the table it locks onto the table; anywhere else in place on the screen.
function toggleLogLock(win: Lockable) {
  const panel = logPanels.get(win.id)
  if (!panel) return
  if (win.lock) return void unlockLog(win)
  const world = viewport.value?.querySelector<HTMLElement>('.table-world')
  const rect = panel.getBoundingClientRect()
  const onTable = measureLogOverTable(win.id) && world
  void keepLogScroll(win.id, () => {
    if (!onTable) {
      win.lock = { on: 'screen' }
      return
    }
    const origin = world.getBoundingClientRect()
    win.lock = { on: 'table', x: (rect.left - origin.left) / camera.zoom, y: (rect.top - origin.top) / camera.zoom, scale: 1 / camera.zoom }
  })
}
// Unlocked, it is back on the screen at its usual size, where its corner lay, and wholly in view
// below the table bar (zoomed in, a log locked onto the table may lie off screen).
async function unlockLog(win: Lockable) {
  const rect = logPanels.get(win.id)?.getBoundingClientRect()
  await keepLogScroll(win.id, () => { win.lock = undefined })
  const panel = logPanels.get(win.id)
  const bar = document.querySelector('.table-bar')?.getBoundingClientRect().bottom ?? 0
  if (panel && rect) movePanel(panel, win.id, rect.left, Math.max(rect.top, bar + 6), true)
  measureLogOverTable(win.id)
}
// The padlock on the Log button in the bar: opens the game log if it was closed, and unlocks it.
async function unlockMainLog() {
  if (!logOpen.value) {
    logOpen.value = true
    await nextTick()
  }
  await unlockLog(mainLog)
}
function closeLog(win: LogWindow) {
  if (win.id === mainLog.id) {
    logOpen.value = false
    return
  }
  tempLogs.value = tempLogs.value.filter(other => other.id !== win.id)
  logFilterOpen.delete(win.id)
  logOverTable.delete(win.id)
  logCard.value = undefined
  // Once it is gone: its size is saved as it unmounts.
  void nextTick(() => forgetPanel(win.id))
}
// On the table, the wheel scrolls a log while it can scroll and zooms the table otherwise,
// and a left press in it neither selects nor clears cards.
function logWheel(win: Lockable, event: WheelEvent) {
  const list = scrollerOf(win.id)
  if (win.lock?.on !== 'table' || !list?.contains(event.target as Node)) return
  const canScroll = event.deltaY < 0 ? list.scrollTop > 0 : list.scrollTop + list.clientHeight < list.scrollHeight - 1
  if (canScroll) event.stopPropagation()
}
function logPress(win: Lockable, event: PointerEvent) {
  if (win.lock?.on === 'table' && event.button === 0) event.stopPropagation()
}

// A player's name pressed in a log and dragged away opens a temporary log of only their lines,
// which follows the pointer until it lets go.
// click: what letting go without dragging does (a line that counts cards opens out to name them).
let nameDrag: { name: string, x: number, y: number, pointer: number, id?: string, click?: () => void } | undefined
const NAME_GRIP = { x: 28, y: 16 }
function pressLogName(name: string | undefined, event: PointerEvent, click?: () => void) {
  if (event.button !== 0 || !name) return
  event.preventDefault()
  event.stopPropagation()
  nameDrag = { name, x: event.clientX, y: event.clientY, pointer: event.pointerId, click }
  window.addEventListener('pointermove', dragLogName)
  window.addEventListener('pointerup', dropLogName)
  window.addEventListener('pointercancel', dropLogName)
}
function dragLogName(event: PointerEvent) {
  const drag = nameDrag
  if (!drag || event.pointerId !== drag.pointer) return
  const left = event.clientX - NAME_GRIP.x
  const top = event.clientY - NAME_GRIP.y
  if (!drag.id) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return
    drag.id = `log-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
    savePanelPlace(drag.id, { left, top })
    tempLogs.value.push({ id: drag.id, filter: [drag.name] })
    return
  }
  const panel = logPanels.get(drag.id)
  if (panel) movePanel(panel, drag.id, left, top)
}
function dropLogName(event: PointerEvent) {
  if (nameDrag && event.pointerId !== nameDrag.pointer) return
  const id = nameDrag?.id
  const click = event.type === 'pointerup' && !id ? nameDrag?.click : undefined
  nameDrag = undefined
  stopNameDrag()
  if (id) void nextTick(() => measureLogOverTable(id))
  click?.()
}
function stopNameDrag() {
  window.removeEventListener('pointermove', dragLogName)
  window.removeEventListener('pointerup', dropLogName)
  window.removeEventListener('pointercancel', dropLogName)
}
onBeforeUnmount(stopNameDrag)

// ── The public chat ─────────────────────────────────────────────────────────

// The chat window's "Public" tab at the table (a useChat channel): everyone here reads it, the
// players write, and the spectators too once any player lets them. The server keeps it while the
// table is open and sends it again on every (re)connect (utils/play TableChatMessage).
const publicKey = `${CHANNEL_PREFIX}${String(route.params.id)}`
const publicMessages = ref<ChannelMessage[]>([])
const spectatorsWrite = ref(false)
const publicSelf = computed(() => normalizeDeckIdentityKey(user.value ?? ''))
const publicAbout = computed(() => (spectatorsWrite.value ? 'Everyone at the table writes here, spectators too' : 'The players write here, spectators read'))
const publicWritable = computed(() => {
  if (spectating.value && !spectatorsWrite.value) return 'Spectators only read here, unless a player lets them write.'
  return connected.value ? '' : 'Not connected to the table.'
})
const TABLE_CHAT_SHOWN = 200
function toChannelMessage(message: TableChatMessage): ChannelMessage {
  return {
    id: message.id, from: message.by, to: publicKey, fromName: message.name, text: message.text, sentAt: new Date(message.at).toISOString(),
    ...(message.spectator ? { spectator: true as const } : {}), ...(message.system ? { system: true as const } : {}),
  }
}
function receiveTableChat(event: Extract<PlayEvent, { type: 'tableChat' | 'tableChatState' }>) {
  if (event.type === 'tableChatState') {
    spectatorsWrite.value = event.spectators
    if (event.messages) publicMessages.value = event.messages.map(toChannelMessage)
    return
  }
  publicMessages.value = [...publicMessages.value, toChannelMessage(event.message)].slice(-TABLE_CHAT_SHOWN)
  if (event.message.by !== publicSelf.value) receiveChannelMessage(publicKey)
}
function sendPublic(value: string) {
  if (publicWritable.value) return publicWritable.value
  if (typeof value === 'string' && value.trim().length > TABLE_CHAT_LENGTH) return `At most ${TABLE_CHAT_LENGTH} characters in the public chat.`
  const text = normalizeTableChat(value)
  if (!text) return ''
  return send({ type: 'tableChat', text }) ? '' : 'Not connected to the table.'
}
// Any player: the server says so to everyone, in the chat too.
function setSpectatorsWrite(event: Event) {
  const box = event.target as HTMLInputElement
  if (!send({ type: 'tableChatSpectators', on: box.checked })) box.checked = spectatorsWrite.value
}
// Before the chat windows below are restored: one of them may be this chat.
onMounted(() => openChannel({
  key: publicKey, name: 'Public', self: publicSelf, about: publicAbout, messages: publicMessages, writable: publicWritable, send: sendPublic,
}))
onBeforeUnmount(() => closeChannel(publicKey))

// ── Chats in windows of their own ───────────────────────────────────────────

// A chat dragged out of the chat window by its portrait or name shows only that chat, in a window
// of its own (UIChatWindow with a chatKey), which locks onto the table or the screen as a log
// does. It stays, reloads included, until its × closes it; meanwhile the chat window leaves that
// chat alone (useChat pinChats). Kept per table and per player signed in.
type ChatPanel = Lockable & { key: string, name: string }
const tableChats = ref<ChatPanel[]>([])
const { activeTab: chatTab } = useChat()
const TABLE_CHATS_KEY = 'lcl-table-chats'
const tableChatsKey = () => `${String(route.params.id)}:${normalizeDeckIdentityKey(user.value ?? '')}`
function readTableChats(): Record<string, ChatPanel[]> {
  try {
    const saved = JSON.parse(localStorage.getItem(TABLE_CHATS_KEY) ?? '{}')
    return saved && typeof saved === 'object' ? saved : {}
  }
  catch {
    return {}
  }
}
onMounted(() => {
  if (!user.value) return
  const saved = readTableChats()[tableChatsKey()]
  if (!Array.isArray(saved)) return
  tableChats.value = saved
    .filter(win => typeof win?.id === 'string' && win.id.startsWith('chat-') && typeof win.key === 'string' && win.key)
    .map(win => ({ id: win.id, key: win.key, name: typeof win.name === 'string' ? win.name : win.key, lock: readLogLock(win.lock) }))
})
watch(tableChats, (windows) => {
  if (!user.value) return
  const all = readTableChats()
  const table = tableChatsKey()
  delete all[table]
  if (windows.length) all[table] = windows
  // Only the latest tables, as with the logs.
  const tables = Object.keys(all)
  for (const old of tables.slice(0, Math.max(0, tables.length - LOG_WINDOW_TABLES))) delete all[old]
  try {
    if (Object.keys(all).length) localStorage.setItem(TABLE_CHATS_KEY, JSON.stringify(all))
    else localStorage.removeItem(TABLE_CHATS_KEY)
  }
  catch { /* storage blocked: the windows stay until the page reloads */ }
}, { deep: true })
watch(() => tableChats.value.map(win => win.key), keys => pinChats(keys), { immediate: true })
// Away from the table, every chat is the chat window's again.
onBeforeUnmount(() => pinChats([]))

// The window's own element (UIChatWindow exposes it). Its ref may not be set yet when this first
// runs, and a drag out needs the element right away: so once more after that.
function setChatPanel(id: string, chat: unknown) {
  const own = chat as { panel?: HTMLElement | null } | null
  setLogPanel(id, own?.panel)
  if (own && !own.panel) void nextTick(() => setLogPanel(id, own.panel))
}
function closeTableChat(win: ChatPanel) {
  tableChats.value = tableChats.value.filter(other => other.id !== win.id)
  logOverTable.delete(win.id)
  void nextTick(() => forgetPanel(win.id))
}

// Pressed in the chat window (its pull) and dragged away: the chat shown there follows the
// pointer in a window of its own until it lets go.
let chatDrag: { key: string, name: string, x: number, y: number, pointer: number, id?: string } | undefined
const CHAT_GRIP = { x: 40, y: 24 }
function pullChat(event: PointerEvent) {
  const tab = chatTab.value
  if (!tab) return
  chatDrag = { key: tab.key, name: tab.name, x: event.clientX, y: event.clientY, pointer: event.pointerId }
  window.addEventListener('pointermove', dragChat)
  window.addEventListener('pointerup', dropChat)
  window.addEventListener('pointercancel', dropChat)
}
function dragChat(event: PointerEvent) {
  const drag = chatDrag
  if (!drag || event.pointerId !== drag.pointer) return
  const left = event.clientX - CHAT_GRIP.x
  const top = event.clientY - CHAT_GRIP.y
  if (!drag.id) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return
    const open = tableChats.value.find(win => win.key === drag.key)
    drag.id = open?.id ?? `chat-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
    if (open) return
    savePanelPlace(drag.id, { left, top })
    tableChats.value.push({ id: drag.id, key: drag.key, name: drag.name })
    return
  }
  const panel = logPanels.get(drag.id)
  if (panel) movePanel(panel, drag.id, left, top)
}
function dropChat(event: PointerEvent) {
  if (chatDrag && event.pointerId !== chatDrag.pointer) return
  const id = chatDrag?.id
  chatDrag = undefined
  stopChatDrag()
  if (id) void nextTick(() => measureLogOverTable(id))
}
function stopChatDrag() {
  window.removeEventListener('pointermove', dragChat)
  window.removeEventListener('pointerup', dropChat)
  window.removeEventListener('pointercancel', dropChat)
}
onBeforeUnmount(stopChatDrag)

function toBottom(card: TableCard) {
  act({ type: 'move', id: card.id, zone: 'library', bottom: true })
}

const peekCount = ref(1)
const lookMode = ref<'scry' | 'surveil' | ''>('')
const cardCount = (value: unknown) => Math.min(100, Math.max(1, Math.floor(Number(value)) || 1))

function look(mode: 'scry' | 'surveil') {
  lookMode.value = mode
  act({ type: 'look', count: cardCount(peekCount.value), mode })
}

// The scry zone's cards lie in one row that scrolls sideways: once it overflows, the mouse
// wheel scrolls it too. A sideways swipe on a touchpad scrolls it as it is.
function scrollLook(event: WheelEvent) {
  const row = event.currentTarget as HTMLElement
  if (row.scrollWidth <= row.clientWidth || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
  event.preventDefault()
  // Firefox counts the wheel in lines, not pixels.
  row.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 32 : 1)
}

// Scry offers top or bottom, surveil top or graveyard; cards dropped in by hand get all three.
function placeLooked(card: TableCard, where: 'top' | 'bottom' | 'graveyard') {
  if (where === 'graveyard') act({ type: 'move', id: card.id, zone: 'graveyard' })
  else act({ type: 'move', id: card.id, zone: 'library', bottom: where === 'bottom' })
}

watch(() => looking.value.length, (count) => {
  if (!count) lookMode.value = ''
})

// ── Your hand: your own order, and double-faced cards turned over to read the back ──

const HAND_KEY = `lcl-hand-order:${String(route.params.id)}`
const handOrder = ref<string[]>([])
onMounted(() => {
  try {
    const saved = JSON.parse(localStorage.getItem(HAND_KEY) ?? '[]')
    if (Array.isArray(saved)) handOrder.value = saved.filter((id: unknown) => typeof id === 'string').slice(0, 250)
  } catch {
    // An unreadable order falls back to the order cards were drawn in.
  }
})
watch(handOrder, (order) => {
  try {
    localStorage.setItem(HAND_KEY, JSON.stringify(order))
  } catch {
    // Storage full or blocked: the order still holds until the page reloads.
  }
})
// Cards you arranged keep their place; new ones join on the right, in the order they arrived.
const hand = computed(() => {
  const rank = new Map(handOrder.value.map((id, index) => [id, index]))
  return cards.value
    .filter(card => card.zone === 'hand')
    .map((card, index) => ({ card, rank: rank.get(card.id) ?? 100_000 + index }))
    .sort((a, b) => a.rank - b.rank)
    .map(entry => entry.card)
})
function placeInHand(id: string, index: number) {
  const ids = hand.value.map(card => card.id).filter(entry => entry !== id)
  ids.splice(Math.max(0, Math.min(index, ids.length)), 0, id)
  handOrder.value = ids
}
// Where in the fan the pointer is: the number of cards whose middle lies left of it.
function handIndexAt(clientX: number, skip?: string) {
  let index = 0
  for (const slot of document.querySelectorAll<HTMLElement>('.hand-fan__slot[data-card-id]')) {
    if (slot.dataset.cardId === skip) continue
    const rect = slot.getBoundingClientRect()
    if (clientX > rect.left + rect.width / 2) index++
  }
  return index
}
// Turned over only on your screen: your hand is yours alone.
const handBack = shallowRef<ReadonlySet<string>>(new Set())
function toggleBack(card: TableCard) {
  if (!card.backImage) return
  const next = new Set(handBack.value)
  if (!next.delete(card.id)) next.add(card.id)
  handBack.value = next
}
function shown(card: TableCard): TableCard {
  return card.zone === 'hand' && handBack.value.has(card.id) ? { ...card, transformed: true } : card
}

// ── Discard at random ───────────────────────────────────────────────────────

// The light skips for this long before it may stop, then rests on the card for the rest of the two seconds.
const DISCARD_SPIN_MS = 1550
const DISCARD_REST_MS = 450
// No answer from the table by then: the hand turns back up and nothing is discarded.
const DISCARD_GIVE_UP_MS = 6000
let discardTimer: ReturnType<typeof setTimeout> | undefined

function discardAtRandom() {
  closeMenu()
  if (!canPlay.value || randomDiscard.value || opening.value || !hand.value.length) return
  const ids = hand.value.map(card => card.id)
  message.value = ''
  if (!send({ type: 'action', action: { type: 'discardRandom' } })) return
  randomDiscard.value = { ids, chosen: '', lit: -1, landed: false }
  skipLight(Date.now())
}

// The table's answer names the card: the one from your hand that is now in your graveyard.
function noteRandomDiscard(view: TableView) {
  const run = randomDiscard.value
  if (!run || run.chosen) return
  const chosen = run.ids.find(id => view.cards.some(card => card.id === id && card.zone === 'graveyard'))
  if (chosen) run.chosen = chosen
}

function skipLight(started: number) {
  const run = randomDiscard.value
  if (!run) return
  const elapsed = Date.now() - started
  const count = hand.value.length
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (run.chosen && (elapsed >= DISCARD_SPIN_MS || reduced)) {
    run.lit = hand.value.findIndex(card => card.id === run.chosen)
    run.landed = true
    discardTimer = setTimeout(finishRandomDiscard, DISCARD_REST_MS)
    return
  }
  if (elapsed > DISCARD_GIVE_UP_MS || !count) return finishRandomDiscard()
  // Never the same card twice in a row, and slower the longer it runs.
  let next = Math.floor(Math.random() * count)
  if (count > 1 && next === run.lit) next = (next + 1) % count
  run.lit = reduced ? -1 : next
  discardTimer = setTimeout(() => skipLight(started), 55 + 210 * Math.min(1, elapsed / DISCARD_SPIN_MS) ** 2)
}

function finishRandomDiscard() {
  clearTimeout(discardTimer)
  const run = randomDiscard.value
  if (!run) return
  // The picked card flies from the fan to your graveyard.
  const card = run.chosen ? cards.value.find(entry => entry.id === run.chosen) : undefined
  const from = run.chosen ? document.querySelector(`.hand-fan__slot[data-card-id="${CSS.escape(run.chosen)}"] .table-card`) : null
  const to = viewport.value?.querySelector(`[data-seat="${CSS.escape(you.value)}"] [data-zone="graveyard"]`)
  if (card?.image && from && to && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) flyFace(from, to, card.image)
  randomDiscard.value = undefined
  const toasts = heldToasts
  heldToasts = []
  for (const event of toasts) showToast(event)
}
onBeforeUnmount(() => clearTimeout(discardTimer))

// A card's face flying from one place to another, drawn outside Vue for the length of the flight.
function flyFace(from: Element, to: Element, image: string) {
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  if (!a.width || !b.width) return
  const img = document.createElement('img')
  Object.assign(img, { src: image, alt: '' })
  Object.assign(img.style, {
    position: 'fixed', left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`,
    zIndex: '60', borderRadius: '5%', pointerEvents: 'none', boxShadow: '0 10px 24px rgba(0,0,0,0.85)',
  })
  document.body.append(img)
  const dx = b.left + b.width / 2 - (a.left + a.width / 2)
  const dy = b.top + b.height / 2 - (a.top + a.height / 2)
  const scale = Math.min(1, b.width / a.width)
  img.animate([
    { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
    { transform: `translate(${dx}px, ${dy}px) rotate(-8deg) scale(${scale})`, opacity: 0.2 },
  ], { duration: 520, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: 'both' })
    .finished.catch(() => undefined).finally(() => img.remove())
}

// While the light skips, every card in your fan lies face down: no name strip, only the sleeve.
// Once it stops, the picked card turns face up.
function fanFace(card: TableCard): TableCard {
  const run = randomDiscard.value
  if (!run || (run.landed && card.id === run.chosen)) return shown(card)
  return { ...card, name: undefined, faceDown: true, transformed: false }
}

// ── Showing your hand, and marks on it ──────────────────────────────────────

const handMenu = ref<{ x: number, y: number }>()
// Whom the hand menu shows your hand to.
const revealTo = ref('')
// Anyone still playing but you.
const revealTargets = computed(() => players.value.filter(player => player.key !== you.value && !player.conceded))
const shownTo = computed(() => state.value?.shownTo ?? [])
const marks = computed(() => state.value?.marks ?? {})
// The hands other players show you, each fanned out in the middle of the screen.
const revealed = computed(() => (state.value?.revealed ?? []).filter(reveal => reveal.cards.length))

// Right-click your hand, or Show hand… on a card in it.
function openHandMenu(event: MouseEvent) {
  if (!canPlay.value || opening.value || randomDiscard.value) return
  closeMenu()
  // The player on turn, or, on your own turn, the player after you.
  const turn = revealTargets.value.find(player => player.key === state.value?.turn)
  revealTo.value = (turn ?? revealTargets.value.find(player => player.key === nextPlayer.value?.key) ?? revealTargets.value[0])?.key ?? ''
  handMenu.value = {
    x: Math.max(8, Math.min(event.clientX || window.innerWidth / 2, window.innerWidth - 284)),
    y: Math.max(8, Math.min(event.clientY || window.innerHeight / 2, window.innerHeight - 8)),
  }
}

// Every card in your hand into your graveyard, after a question: one click would be costly.
async function discardHand() {
  const ids = hand.value.map(card => card.id)
  if (!ids.length || !canPlay.value) return
  closeMenu()
  const confirmed = await askConfirm({
    title: 'Discard your whole hand?',
    message: `All ${ids.length === 1 ? 'your card goes' : `${ids.length} cards go`} into your graveyard.`,
    confirmLabel: 'Discard hand',
  })
  // discardHand: the button itself was used (TINYBONES, DISCARD PARTY: server/utils/playTable).
  if (confirmed && canPlay.value) moveCards(ids.filter(id => hand.value.some(card => card.id === id)).map(id => ({ id })), 'graveyard', { discardHand: true })
}

function revealHand() {
  if (revealTo.value) act({ type: 'revealHand', to: revealTo.value })
  closeMenu()
}

function stopShowing(to: string) {
  act({ type: 'endReveal', by: you.value, to })
}

function markRevealed(card: TableCard) {
  act({ type: 'markHandCard', id: card.id })
}

// ── The table and its camera ────────────────────────────────────────────────

// One fixed table for everyone, as in a tabletop simulator: every battlefield, zone column and
// card has the same size in table pixels on every screen, and the camera only scales and moves
// the whole table. So a card laid out on a big screen lands in the same place, at the same size
// against its battlefield, on a tablet. Card places stay percentages of the battlefield.
const TABLE = {
  // One battlefield, and the zone column beside it (command zone, library, graveyard, exile).
  fieldW: 1200,
  fieldH: 660,
  dockW: 104,
  // A seat's frame (padding and border), the seams between seats, the rim around them.
  frame: 4,
  seam: 1,
  pad: 28,
  // Outside the rim: above and below the table the strips where players hold their hands and
  // their name plates lie (portrait, name, life), and room at the sides for the portraits.
  handStrip: 108,
  handGap: 26,
  side: 64,
} as const
const SEAT_W = TABLE.fieldW + TABLE.dockW + TABLE.frame
// The widest row sets the table's width, at least two seats. Alone in every row (two players)
// each battlefield takes that whole width; a row with fewer seats has them in its middle.
// Above the table lie the hands and name plates of the seats across it, below it those of your
// row (your hand is in the HUD). `width` and `height` are the whole: what the camera fits.
const tableLayout = computed(() => {
  const rows = [upper.value, lower.value].filter(row => row.length)
  const cols = Math.max(1, ...rows.map(row => row.length))
  const across = Math.max(2, cols)
  const inner = across * SEAT_W + (across - 1) * TABLE.seam
  const count = Math.max(1, rows.length)
  const table = count * (TABLE.fieldH + TABLE.frame) + (count - 1) * TABLE.seam + 2 * TABLE.pad
  const top = upper.value.length ? TABLE.handStrip : 0
  const bottom = lower.value.length ? TABLE.handStrip : 0
  const fieldW = cols === 1 ? inner - TABLE.dockW - TABLE.frame : TABLE.fieldW
  return {
    fieldW,
    // A seat alone in a row narrower than the table (three players): how far its cloth reaches
    // out on either side, to the table's rim.
    spread: cols > 1 ? (inner - (fieldW + TABLE.dockW + TABLE.frame)) / 2 : 0,
    width: inner + 2 * TABLE.pad + 2 * TABLE.side,
    table,
    top,
    height: top + table + bottom,
  }
})
const worldStyle = computed(() => ({
  'width': `${tableLayout.value.width}px`,
  'height': `${tableLayout.value.height}px`,
  'padding': `${tableLayout.value.top}px ${TABLE.side}px 0`,
  'transform': `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`,
  '--field-w': `${tableLayout.value.fieldW}px`,
  '--field-h': `${TABLE.fieldH}px`,
  '--dock-w': `${TABLE.dockW}px`,
  '--seam': `${TABLE.seam}px`,
  '--hand-gap': `${TABLE.handGap}px`,
  // From a seat's edge to the table's outer edge: its padding and the 1px rim.
  '--rim': `${TABLE.pad + 1}px`,
}))
const tableStyle = computed(() => ({ height: `${tableLayout.value.table}px`, padding: `${TABLE.pad}px` }))

// The table fits the screen above the HUD (your hand, Pass turn, the scry zone), so the HUD
// covers no card until you zoom in or drag the table under it. The wheel (or a pinch) zooms
// towards the pointer, right- or middle-dragging the felt (one finger on a touch screen) moves
// the table. Until you do either, it keeps fitting the screen when the window changes size.
const viewport = ref<HTMLElement>()
const hudEl = ref<HTMLElement>()
const zoomToolsEl = ref<HTMLElement>()
const turnDockEl = ref<HTMLElement>()
const camera = reactive({ x: 0, y: 0, zoom: 1 })
// How the camera follows the screen: 'table' fits the whole table above the HUD, 'anchor' the
// table and every portrait at its corners on the whole board; null after you zoom or drag.
const fitMode = ref<'table' | 'anchor' | null>('table')
const fitted = computed(() => fitMode.value === 'table')
const anchored = computed(() => fitMode.value === 'anchor')
let pan: { x: number, y: number, startX: number, startY: number, pointer: number } | undefined
const panning = ref(false)
// The board's size on screen, and the part of it the table fits into: above the HUD.
// `reserve`: room kept free at either side of the table's body for the turn panel at the right.
const board = reactive({ width: 0, height: 0, room: 0, reserve: 0 })
const CAMERA_MARGIN = 8

function measureView() {
  const bounds = viewport.value?.getBoundingClientRect()
  if (!bounds?.width) return
  const hud = hudEl.value?.getBoundingClientRect()
  board.width = bounds.width
  board.height = bounds.height
  board.room = Math.max(120, hud?.height ? Math.min(bounds.height, hud.top - bounds.top) : bounds.height)
  const dock = turnDockEl.value?.getBoundingClientRect()
  board.reserve = dock?.width ? bounds.right - dock.left + 8 : 0
}
const fitZoom = computed(() => {
  if (!board.width || !board.room) return 1
  return Math.max(0.05, Math.min(
    (board.width - 2 * CAMERA_MARGIN) / tableLayout.value.width,
    (board.room - 2 * CAMERA_MARGIN) / tableLayout.value.height,
    // The table's body (without the margins at its sides) clear of the turn panel.
    (board.width - 2 * Math.max(CAMERA_MARGIN, board.reserve)) / (tableLayout.value.width - 2 * TABLE.side),
  ))
})
// Down to 40% of the fitted size: the table then spans at most 40% of the room's width and
// height, leaving space around it for a log or the stack.
const zoomRange = computed(() => ({ min: fitZoom.value * 0.4, max: Math.max(2.5, fitZoom.value * 4) }))
// The zoom shown in the top bar: 100% is the whole table on screen.
const zoomPercent = computed(() => Math.round(camera.zoom / fitZoom.value * 100))

// Zoomed in, the board moves this share of the room past the far edge of what it holds, so there
// is room to act beside the table.
const CAMERA_SLACK = 0.25

// What the camera may reach, in table pixels: the table, and every log or chat locked onto it,
// wherever it lies beside the table.
function cameraExtent() {
  const box = { left: 0, top: 0, right: tableLayout.value.width, bottom: tableLayout.value.height }
  for (const win of [...logWindows.value, ...tableChats.value]) {
    if (win.lock?.on !== 'table') continue
    const panel = logPanels.get(win.id)
    if (!panel?.offsetWidth) continue
    box.left = Math.min(box.left, win.lock.x)
    box.top = Math.min(box.top, win.lock.y)
    box.right = Math.max(box.right, win.lock.x + panel.offsetWidth * win.lock.scale)
    box.bottom = Math.max(box.bottom, win.lock.y + panel.offsetHeight * win.lock.scale)
  }
  return box
}

// A table smaller than the room can move anywhere inside it; a larger one past its edges by a
// quarter of the room, its foot up to the HUD. Windows locked onto the table beside it widen
// that reach, so each can be brought into view whatever the zoom.
function clampCamera() {
  camera.zoom = Math.min(zoomRange.value.max, Math.max(zoomRange.value.min, camera.zoom))
  // The camera offsets that keep content from `from` to `to` (table pixels) inside the room when
  // it fits, or its edges outside the room when it does not.
  const reach = (from: number, to: number, space: number) => {
    const near = CAMERA_MARGIN - from * camera.zoom
    const far = space - CAMERA_MARGIN - to * camera.zoom
    if (near <= far) return [near, far] as const
    const slack = space * CAMERA_SLACK
    return [far - slack, near + slack] as const
  }
  const keep = (offset: number, ...ranges: (readonly [number, number])[]) =>
    Math.min(Math.max(...ranges.map(range => range[1])), Math.max(Math.min(...ranges.map(range => range[0])), offset))
  const extent = cameraExtent()
  camera.x = keep(camera.x, reach(0, tableLayout.value.width, board.width), reach(extent.left, extent.right, board.width))
  camera.y = keep(camera.y, reach(0, tableLayout.value.height, board.room), reach(extent.top, extent.bottom, board.room))
}

function fitTable() {
  measureView()
  camera.zoom = fitZoom.value
  camera.x = (board.width - tableLayout.value.width * camera.zoom) / 2
  camera.y = (board.room - tableLayout.value.height * camera.zoom) / 2
  fitMode.value = 'table'
}
const resetZoom = fitTable

// The table and all portraits exactly on screen, centred, on the whole board: the HUD floats
// over the table's foot. Measured in table pixels from the seat grid and the portraits.
function anchorTable() {
  measureView()
  const boardEl = viewport.value
  const grid = boardEl?.querySelector('.seat-grid')
  if (!boardEl || !grid || !board.width) return fitTable()
  const origin = boardEl.getBoundingClientRect()
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const el of [grid, ...boardEl.querySelectorAll('.seat__crest')]) {
    const rect = el.getBoundingClientRect()
    box.left = Math.min(box.left, (rect.left - origin.left - camera.x) / camera.zoom)
    box.top = Math.min(box.top, (rect.top - origin.top - camera.y) / camera.zoom)
    box.right = Math.max(box.right, (rect.right - origin.left - camera.x) / camera.zoom)
    box.bottom = Math.max(box.bottom, (rect.bottom - origin.top - camera.y) / camera.zoom)
  }
  // Clear of the zoom column at the left, on both sides so the table stays centred.
  const margin = 4
  const side = (zoomToolsEl.value?.getBoundingClientRect().right ?? 0) - origin.left + margin
  const gridRect = grid.getBoundingClientRect()
  const gridWidth = gridRect.width / camera.zoom
  const zoom = Math.max(0.05, Math.min(
    (board.width - 2 * Math.max(margin, side)) / (box.right - box.left),
    // The table's body clear of the turn panel; the portraits at its corners may reach past it.
    (board.width - 2 * Math.max(margin, board.reserve)) / gridWidth,
    (board.height - 2 * margin) / (box.bottom - box.top),
  ))
  camera.zoom = Math.min(zoomRange.value.max, zoom)
  camera.x = (board.width - (box.right - box.left) * camera.zoom) / 2 - box.left * camera.zoom
  camera.y = (board.height - (box.bottom - box.top) * camera.zoom) / 2 - box.top * camera.zoom
  fitMode.value = 'anchor'
}

// Zooms to `next`, keeping the table point under (x, y) on the board where it is.
function zoomAt(next: number, x: number, y: number) {
  const zoom = Math.min(zoomRange.value.max, Math.max(zoomRange.value.min, next))
  const ratio = zoom / camera.zoom
  camera.x = x - (x - camera.x) * ratio
  camera.y = y - (y - camera.y) * ratio
  camera.zoom = zoom
  fitMode.value = null
  clampCamera()
}

function zoom(event: WheelEvent) {
  if (!viewport.value || event.shiftKey) return
  event.preventDefault()
  const bounds = viewport.value.getBoundingClientRect()
  zoomAt(camera.zoom * Math.exp(-event.deltaY * 0.0014), event.clientX - bounds.left, event.clientY - bounds.top)
}

// The top bar's − and + zoom towards the middle of the room above the HUD.
function zoomStep(factor: number) {
  zoomAt(camera.zoom * factor, board.width / 2, board.room / 2)
}

// Two fingers on the board pinch the table, whatever they first touched.
const touches = new Map<number, { x: number, y: number }>()
let pinch: { distance: number, zoom: number, x: number, y: number, mid: { x: number, y: number } } | undefined
function touchSpread() {
  const [a, b] = [...touches.values()]
  if (!a || !b) return undefined
  const bounds = viewport.value?.getBoundingClientRect()
  return {
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    mid: { x: (a.x + b.x) / 2 - (bounds?.left ?? 0), y: (a.y + b.y) / 2 - (bounds?.top ?? 0) },
  }
}
function startPinch(event: PointerEvent) {
  if (event.pointerType !== 'touch') return false
  touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
  if (touches.size !== 2) return false
  const spread = touchSpread()
  if (!spread) return false
  // The first finger was panning, drawing a rectangle or a line: the pinch takes over.
  pan = undefined
  panning.value = false
  marquee.value = undefined
  pencil.drop()
  for (const pointer of touches.keys()) {
    try { viewport.value?.setPointerCapture(pointer) } catch {}
  }
  pinch = { ...spread, zoom: camera.zoom, x: camera.x, y: camera.y }
  return true
}
function movePinch(event: PointerEvent) {
  if (!touches.has(event.pointerId)) return false
  touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
  const spread = pinch && touchSpread()
  if (!pinch || !spread) return false
  const zoom = Math.min(zoomRange.value.max, Math.max(zoomRange.value.min, pinch.zoom * spread.distance / pinch.distance))
  // The table point that lay between the fingers stays between them.
  camera.x = spread.mid.x - (pinch.mid.x - pinch.x) / pinch.zoom * zoom
  camera.y = spread.mid.y - (pinch.mid.y - pinch.y) / pinch.zoom * zoom
  camera.zoom = zoom
  fitMode.value = null
  clampCamera()
  return true
}
function endPinch(event?: PointerEvent) {
  if (event) touches.delete(event.pointerId)
  else touches.clear()
  if (touches.size < 2) pinch = undefined
}

function startPan(event: PointerEvent) {
  if (startPinch(event) || pinch) return
  const target = event.target as Element
  leftClick = undefined
  // A middle click that does not drag pings the spot; a middle drag still pans.
  middleClick = event.button === 1 ? { x: event.clientX, y: event.clientY, pointer: event.pointerId } : undefined
  // Drawing an area: left-drag on your own empty battlefield.
  if (event.button === 0 && nodeMode.value) {
    if (canPlay.value && target.closest('.seat--self .seat__field') && !target.closest('.table-card, button, input, select, textarea, a')) startNode(event)
    return
  }
  // The pencil or its eraser: a left-drag (or a finger) on any battlefield, cards included.
  if (event.button === 0 && drawTool.value && canPlay.value && target.closest('.seat__field') && !target.closest('button, input, select, textarea, a')) {
    closeMenu()
    return pencil.start(event)
  }
  const control = target.closest('.table-card, button, input, select, textarea, a, .zone, .life-tile, .node-area__label')
  // Left-dragging empty battlefield draws a selection rectangle, zoomed or not. A finger has
  // no right button, so on a touch screen it still pans.
  if (event.button === 0 && event.pointerType !== 'touch') {
    if (control) return
    if (canPlay.value && target.closest('.seat__field')) startMarquee(event)
    // Elsewhere on the felt a left click, not a drag, still clears the selection.
    else leftClick = { x: event.clientX, y: event.clientY, pointer: event.pointerId }
    return
  }
  // Right- or middle-dragging anything but a card or a control moves the board. A player's
  // name counts as one here: right-clicking it opens their menu.
  if (event.button !== 0 && event.button !== 1 && event.button !== 2) return
  if (control || target.closest('.seat__player')) return
  event.preventDefault()
  closeMenu()
  viewport.value?.setPointerCapture(event.pointerId)
  pan = { x: event.clientX - camera.x, y: event.clientY - camera.y, startX: event.clientX, startY: event.clientY, pointer: event.pointerId }
  panning.value = true
}
let leftClick: { x: number, y: number, pointer: number } | undefined

// Windows opens the context menu when the right button comes up, wherever a drag ended.
function blockNextMenu() {
  const blockMenu = (event: Event) => event.preventDefault()
  window.addEventListener('contextmenu', blockMenu, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('contextmenu', blockMenu, { capture: true }), 300)
}

function movePan(event: PointerEvent) {
  if (movePinch(event)) return
  moveMarquee(event)
  moveNode(event)
  pencil.move(event)
  if (pan?.pointer !== event.pointerId) return
  if (Math.abs(event.clientX - pan.startX) + Math.abs(event.clientY - pan.startY) > 3) fitMode.value = null
  camera.x = event.clientX - pan.x
  camera.y = event.clientY - pan.y
  clampCamera()
}

function stopPan(event?: PointerEvent) {
  endPinch(event)
  endMarquee()
  endNode(event)
  pencil.end(event)
  const still = (x: number, y: number) => event && Math.abs(event.clientX - x) < 4 && Math.abs(event.clientY - y) < 4
  // A left click (or a tap) on empty felt, not a drag, still clears the selection.
  const click = event?.button !== 0 ? undefined
    : leftClick?.pointer === event.pointerId ? leftClick
    : pan?.pointer === event.pointerId ? { x: pan.startX, y: pan.startY } : undefined
  if (click && event?.type === 'pointerup' && still(click.x, click.y) && !(event.shiftKey || event.ctrlKey || event.metaKey)) clearSelection()
  // A right-drag that moved the board opens no menu where it ends.
  if (event && pan?.pointer === event.pointerId && event.button === 2 && !still(pan.startX, pan.startY)) blockNextMenu()
  if (event?.type === 'pointerup' && event.button === 1 && middleClick?.pointer === event.pointerId && still(middleClick.x, middleClick.y)) {
    ping(cursorShare.spotOf(event.clientX, event.clientY))
  }
  middleClick = undefined
  leftClick = undefined
  pan = undefined
  panning.value = false
}

// Holding the arrow keys moves the camera smoothly over the table, as far as a drag could
// take it; with Shift it moves faster. Each key's push on the table, in screen pixels.
const ARROW_PUSH: Record<string, [number, number]> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
const ARROW_SPEED = 800
const ARROW_SPEED_FAST = 2000
const heldArrows = new Set<string>()
let arrowFast = false
let arrowFrame = 0
let arrowTime = 0
function arrowStep(time: number) {
  const seconds = Math.min(0.05, Math.max(0, time - arrowTime) / 1000)
  arrowTime = time
  let dx = 0
  let dy = 0
  for (const key of heldArrows) {
    dx += ARROW_PUSH[key]![0]
    dy += ARROW_PUSH[key]![1]
  }
  const length = Math.hypot(dx, dy)
  if (length) {
    const step = (arrowFast ? ARROW_SPEED_FAST : ARROW_SPEED) * seconds / length
    camera.x += dx * step
    camera.y += dy * step
    fitMode.value = null
    clampCamera()
  }
  arrowFrame = heldArrows.size ? requestAnimationFrame(arrowStep) : 0
}
function holdArrow(key: string, fast: boolean) {
  heldArrows.add(key)
  arrowFast = fast
  if (arrowFrame) return
  arrowTime = performance.now()
  arrowFrame = requestAnimationFrame(arrowStep)
}
function releaseArrow(key?: string) {
  if (key) heldArrows.delete(key)
  else heldArrows.clear()
  if (!heldArrows.size && arrowFrame) {
    cancelAnimationFrame(arrowFrame)
    arrowFrame = 0
  }
}

// The board and the HUD change size with the window, the HUD also with your hand's size and the
// screen's breakpoints: a fitted table fits again, a zoomed one stays inside the room.
let viewObserver: ResizeObserver | undefined
function onViewResize() {
  measureView()
  if (fitted.value) fitTable()
  else if (anchored.value) anchorTable()
  else clampCamera()
}
watch([viewport, hudEl, turnDockEl], ([boardEl, hud, dock]) => {
  if (!import.meta.client) return
  viewObserver?.disconnect()
  viewObserver = new ResizeObserver(onViewResize)
  if (boardEl) viewObserver.observe(boardEl)
  if (hud) viewObserver.observe(hud)
  if (dock) viewObserver.observe(dock)
  onViewResize()
})
// Someone joins or leaves the table, or you sit down: the table's shape changes.
// Compared as one string: the layout is recomputed with every table update.
watch(() => `${tableLayout.value.width}x${tableLayout.value.height}x${tableLayout.value.fieldW}`, () => nextTick(() => anchored.value ? anchorTable() : fitTable()))

// A point on screen as a position on your own play area, or nothing outside it.
function ownAreaPoint(clientX: number, clientY: number) {
  const area = viewport.value?.querySelector<HTMLElement>('.seat--self .seat__area')
  const bounds = area?.getBoundingClientRect()
  if (!area || !bounds?.width || clientX < bounds.left || clientX > bounds.right || clientY < bounds.top || clientY > bounds.bottom) return undefined
  const probe = area.querySelector<HTMLElement>('.seat__probe')?.getBoundingClientRect()
  return {
    x: (clientX - bounds.left) / bounds.width * 100,
    y: (clientY - bounds.top) / bounds.height * 100,
    // A card's size there, as a percentage of the play area.
    card: { w: (probe?.width ?? 0) / bounds.width * 100, h: (probe?.height ?? 0) / bounds.height * 100 },
    bounds,
  }
}

// ── Labelled areas ("nodes") on your battlefield ────────────────────────────

const nodeMode = ref(false)
const nodeDraft = ref<{ x0: number, y0: number, x1: number, y1: number, pointer: number, bounds: DOMRect }>()
const nodeForm = ref<{ id?: string, x: number, y: number, w: number, h: number, text: string, left: number, top: number }>()
const nodeInput = ref<HTMLTextAreaElement>()
const nodeDraftStyle = computed(() => {
  const draft = nodeDraft.value
  if (!draft) return undefined
  const clampX = (value: number) => Math.min(draft.bounds.right, Math.max(draft.bounds.left, value))
  const clampY = (value: number) => Math.min(draft.bounds.bottom, Math.max(draft.bounds.top, value))
  const left = clampX(Math.min(draft.x0, draft.x1))
  const top = clampY(Math.min(draft.y0, draft.y1))
  return {
    left: `${left}px`, top: `${top}px`,
    width: `${clampX(Math.max(draft.x0, draft.x1)) - left}px`, height: `${clampY(Math.max(draft.y0, draft.y1)) - top}px`,
  }
})
// While a new area is being named, the rectangle just drawn stays on your battlefield. Your
// battlefield's place on the table is taken when the form opens (in table pixels); the camera
// then places the rectangle, so it follows the table if you zoom or move it meanwhile.
const nodeFieldWorld = ref<{ left: number, top: number, width: number, height: number, originX: number, originY: number }>()
function measureNodeField() {
  const origin = viewport.value?.getBoundingClientRect()
  const bounds = viewport.value?.querySelector<HTMLElement>('.seat--self .seat__area')?.getBoundingClientRect()
  nodeFieldWorld.value = origin && bounds?.width
    ? {
        left: (bounds.left - origin.left - camera.x) / camera.zoom, top: (bounds.top - origin.top - camera.y) / camera.zoom,
        width: bounds.width / camera.zoom, height: bounds.height / camera.zoom, originX: origin.left, originY: origin.top,
      }
    : undefined
}
const nodePendingStyle = computed(() => {
  const form = nodeForm.value
  const field = nodeFieldWorld.value
  if (!form || form.id || !field) return undefined
  const left = field.originX + camera.x + (field.left + form.x / 100 * field.width) * camera.zoom
  const top = field.originY + camera.y + (field.top + form.y / 100 * field.height) * camera.zoom
  return {
    left: `${left}px`, top: `${top}px`,
    width: `${form.w / 100 * field.width * camera.zoom}px`, height: `${form.h / 100 * field.height * camera.zoom}px`,
  }
})
const areasOf = (player: string) => (state.value?.areas ?? []).filter(area => area.owner === player)

function startNode(event: PointerEvent) {
  const point = ownAreaPoint(event.clientX, event.clientY)
  if (!point) return
  event.preventDefault()
  closeMenu()
  viewport.value?.setPointerCapture(event.pointerId)
  nodeDraft.value = { x0: event.clientX, y0: event.clientY, x1: event.clientX, y1: event.clientY, pointer: event.pointerId, bounds: point.bounds }
}

function moveNode(event: PointerEvent) {
  if (nodeDraft.value?.pointer !== event.pointerId) return
  nodeDraft.value.x1 = event.clientX
  nodeDraft.value.y1 = event.clientY
}

async function endNode(event?: PointerEvent) {
  const draft = nodeDraft.value
  if (!draft || (event && event.pointerId !== draft.pointer)) return
  nodeDraft.value = undefined
  const { bounds } = draft
  const toX = (value: number) => Math.min(100, Math.max(0, (value - bounds.left) / bounds.width * 100))
  const toY = (value: number) => Math.min(100, Math.max(0, (value - bounds.top) / bounds.height * 100))
  const x = toX(Math.min(draft.x0, draft.x1))
  const y = toY(Math.min(draft.y0, draft.y1))
  const w = toX(Math.max(draft.x0, draft.x1)) - x
  const h = toY(Math.max(draft.y0, draft.y1)) - y
  // Too small to be meant: a click, not a rectangle.
  if (w < 2 || h < 2) return
  nodeMode.value = false
  const round = (value: number) => Math.round(value * 100) / 100
  measureNodeField()
  openNodeForm({ x: round(x), y: round(y), w: round(w), h: round(h), text: '' }, draft.x1, draft.y1)
}

async function openNodeForm(area: { id?: string, x: number, y: number, w: number, h: number, text: string }, clientX: number, clientY: number) {
  nodeForm.value = {
    ...area,
    left: Math.max(10, Math.min(clientX + 12, window.innerWidth - 300)),
    top: Math.max(10, Math.min(clientY - 40, window.innerHeight - 200)),
  }
  await nextTick()
  fitNodeInput()
  nodeInput.value?.focus()
}

// One line tall until Shift+Enter (or wrapping) needs another.
function fitNodeInput() {
  const input = nodeInput.value
  if (!input) return
  input.style.height = 'auto'
  input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`
}

// Beside the area, not over it: its edges and corners stay free to drag for a new size.
function editArea(area: TableArea) {
  const box = document.querySelector(`[data-area-id="${area.id}"]`)?.getBoundingClientRect()
  if (!box) return openNodeForm(area, pointer.x, pointer.y)
  const room = box.right + 12 + 300 <= window.innerWidth
  openNodeForm(area, room ? box.right + 4 : box.left - 316, box.top + 40)
}

function saveNode() {
  const form = nodeForm.value
  if (!form) return
  if (form.id) act({ type: 'areaText', id: form.id, text: form.text })
  else act({ type: 'area', x: form.x, y: form.y, w: form.w, h: form.h, text: form.text })
  nodeForm.value = undefined
}

function toggleNodeMode() {
  nodeMode.value = !nodeMode.value
  nodeForm.value = undefined
  if (nodeMode.value) drawTool.value = null
}

// ── The pencil: freehand lines on the battlefields ──────────────────────────

// Lines lie under the cards and over the areas, for everyone (composables/useTablePencil).
// While the pencil or its eraser is picked, a left-drag on any battlefield draws or wipes
// instead of selecting, and the cards let the pointer through, so a line can start on one.
const pencil = useTablePencil({
  viewport, camera, canPlay: () => canPlay.value, act,
  you: () => you.value,
  lines: () => state.value?.lines,
})
const { tool: drawTool, color: drawColor, width: drawWidth, linesBySeat } = pencil
// One thing is drawn at a time: the pencil puts a waiting area away.
watch(drawTool, (tool) => {
  if (!tool) return pencil.drop()
  nodeMode.value = false
  nodeDraft.value = undefined
})

// ── Selection: several of your battlefield cards handled at once ───────────

const selected = shallowRef<ReadonlySet<string>>(new Set())
const selectedCards = computed(() => cards.value.filter(card => selected.value.has(card.id)))
// Your graveyard or exile can be selected as a whole, by holding the button down on it.
const PILE_ZONES: readonly PlayZone[] = ['graveyard', 'exile']
const selectable = (card: TableCard) => (card.zone === 'battlefield' || PILE_ZONES.includes(card.zone)) && mine(card)
const pileSelected = computed(() => selectedCards.value.some(card => PILE_ZONES.includes(card.zone)))
const marquee = ref<{ x0: number, y0: number, x1: number, y1: number, pointer: number, additive: boolean }>()
const marqueeStyle = computed(() => {
  const box = marquee.value
  if (!box) return undefined
  return {
    left: `${Math.min(box.x0, box.x1)}px`, top: `${Math.min(box.y0, box.y1)}px`,
    width: `${Math.abs(box.x1 - box.x0)}px`, height: `${Math.abs(box.y1 - box.y0)}px`,
  }
})

function clearSelection() {
  if (selected.value.size) selected.value = new Set()
}

function toggleSelected(card: TableCard) {
  const next = new Set(selected.value)
  if (!next.delete(card.id)) next.add(card.id)
  selected.value = next
}

function selectAll() {
  selected.value = new Set(cards.value.filter(card => card.zone === 'battlefield' && mine(card)).map(card => card.id))
}

function selectPile(zone: PlayZone) {
  if (!canPlay.value) return
  closeMenu()
  selected.value = new Set(cards.value.filter(card => card.zone === zone && card.owner === you.value).map(card => card.id))
}

// Holding the button on a battlefield card selects the stack it lies in: every card of yours on
// that battlefield joined to it by lying over a good part of another (a pile from a drop, Stack
// or the sort, a fanned pile). Copies side by side are not a stack. Lands in an automatic row
// keep to the row and are never picked up with it. Dragging any of them then moves them all.
const STACK_OVERLAP = 0.4
function selectStack(card: TableCard) {
  if (!canPlay.value || card.zone !== 'battlefield') return
  const size = fieldCardSize(card.controller)
  const seat = players.value.find(player => player.key === card.controller)
  const inRow = (entry: TableCard) => Boolean(seat && !seat.manualLands && isLandCard(entry))
  if (!size || inRow(card)) return
  const spotOf = (entry: TableCard) => entry.x !== undefined && entry.y !== undefined ? { x: entry.x, y: entry.y } : fieldPosition(entry.id)
  const field = cards.value.filter(entry => entry.zone === 'battlefield' && entry.controller === card.controller && mine(entry) && !inRow(entry))
    .flatMap((entry) => {
      const spot = spotOf(entry)
      return spot ? [{ card: entry, ...spot }] : []
    })
  const overlaps = (a: { x: number, y: number }, b: { x: number, y: number }) =>
    Math.max(0, size.w - Math.abs(a.x - b.x)) * Math.max(0, size.h - Math.abs(a.y - b.y)) >= size.w * size.h * STACK_OVERLAP
  const start = field.find(entry => entry.card.id === card.id)
  if (!start) return
  const pile = [start]
  const rest = field.filter(entry => entry !== start)
  for (let index = 0; index < pile.length; index++) {
    for (let at = rest.length - 1; at >= 0; at--) {
      if (overlaps(pile[index]!, rest[at]!)) pile.push(...rest.splice(at, 1))
    }
  }
  closeMenu()
  selected.value = new Set(pile.map(entry => entry.card.id))
}

// A selected pile stays lit until you press anywhere but the pile or the selection bar.
function dropPileSelection(event: PointerEvent) {
  if (!pileSelected.value) return
  if ((event.target as HTMLElement | null)?.closest?.('.zone--selected, .selection-bar')) return
  clearSelection()
}
onMounted(() => window.addEventListener('pointerdown', dropPileSelection, { capture: true }))
onBeforeUnmount(() => window.removeEventListener('pointerdown', dropPileSelection, { capture: true }))

// Cards from a pile land fanned out from one spot, each a little right of the one before and
// each row a little lower, so every name stays readable. Positions are percentages of the play
// area, card the size of a card there.
function fanOnField(ids: string[], x: number, y: number, card: { w: number, h: number }) {
  const maxX = Math.max(0, 100 - card.w)
  const maxY = Math.max(0, 100 - card.h)
  const stepX = Math.max(1, card.w * 0.4)
  const stepY = Math.max(1, card.h * 0.2)
  const across = Math.max(1, Math.min(ids.length, Math.floor(maxX / stepX) + 1))
  const left = Math.min(maxX - (across - 1) * stepX, Math.max(0, x))
  const top = Math.min(maxY, Math.max(0, y))
  const round = (value: number) => Math.round(value * 100) / 100
  return ids.map((id, index) => ({
    id,
    x: round(Math.max(0, left + (index % across) * stepX)),
    y: round(Math.min(maxY, top + Math.floor(index / across) * stepY)),
  }))
}

// The selection bar's Battlefield button: the selected pile fans out on your battlefield.
function selectionToField() {
  const area = viewport.value?.querySelector<HTMLElement>('.seat--self .seat__area')?.getBoundingClientRect()
  const point = area && ownAreaPoint(area.left + area.width / 2, area.top + area.height / 2)
  if (!point) return
  const ids = selectedCards.value.filter(card => card.zone !== 'battlefield').map(card => card.id)
  moveCards(clearAllOfBox(fanOnField(ids, point.x - point.card.w, point.y - point.card.h, point.card), point.card, lifeBoxOf(you.value)), 'battlefield')
}

function startMarquee(event: PointerEvent) {
  event.preventDefault()
  closeMenu()
  viewport.value?.setPointerCapture(event.pointerId)
  marquee.value = {
    x0: event.clientX, y0: event.clientY, x1: event.clientX, y1: event.clientY,
    pointer: event.pointerId, additive: event.shiftKey || event.ctrlKey || event.metaKey,
  }
}

function moveMarquee(event: PointerEvent) {
  if (marquee.value?.pointer !== event.pointerId) return
  marquee.value.x1 = event.clientX
  marquee.value.y1 = event.clientY
}

// Every card of yours the rectangle touches is selected; Shift or Ctrl adds to the selection.
function endMarquee() {
  const box = marquee.value
  if (!box) return
  marquee.value = undefined
  const left = Math.min(box.x0, box.x1)
  const right = Math.max(box.x0, box.x1)
  const top = Math.min(box.y0, box.y1)
  const bottom = Math.max(box.y0, box.y1)
  // A click on empty felt, not a drag, clears the selection.
  if (right - left < 4 && bottom - top < 4) {
    if (!box.additive) clearSelection()
    return
  }
  const byId = new Map(cards.value.map(card => [card.id, card]))
  const next = new Set(box.additive ? selected.value : [])
  for (const element of viewport.value?.querySelectorAll<HTMLElement>('.seat__card[data-card-id]') ?? []) {
    const card = byId.get(element.dataset.cardId!)
    const rect = (element.firstElementChild ?? element).getBoundingClientRect()
    if (card && selectable(card) && rect.left < right && rect.right > left && rect.top < bottom && rect.bottom > top) next.add(card.id)
  }
  selected.value = next
}

// Cards that leave the battlefield or your hands drop out of the selection.
watch(cards, (list) => {
  if (!selected.value.size) return
  const keep = new Set(list.filter(card => selected.value.has(card.id) && selectable(card)).map(card => card.id))
  if (keep.size !== selected.value.size) selected.value = keep
})

// Batches stay well under the socket's message size limit.
function moveCards(entries: Array<{ id: string, x?: number, y?: number }>, zone: PlayZone, options: { controller?: string, bottom?: boolean, discardHand?: true } = {}) {
  const size = entries.some(entry => entry.x !== undefined) ? 40 : 60
  for (let index = 0; index < entries.length; index += size) {
    act({ type: 'moveMany', cards: entries.slice(index, index + size), zone, ...options })
  }
}

function moveSelected(zone: PlayZone, options: { bottom?: boolean } = {}) {
  moveCards(selectedCards.value.map(card => ({ id: card.id })), zone, options)
  if (zone !== 'battlefield') clearSelection()
}

// Stack: the selected cards on a battlefield go into one pile where the highest of them lies,
// each a little lower than the one before and on top of it, in the order they lie on each other
// now, so every card's name shows. Lands in an automatic row keep the row.
const stackable = computed(() => pileSelected.value ? [] : selectedCards.value.filter((card) => {
  if (card.zone !== 'battlefield' || !mine(card)) return false
  const seat = players.value.find(player => player.key === card.controller)
  return !(seat && !seat.manualLands && isLandCard(card))
}))
function stackSelected() {
  const groups = new Map<string, TableCard[]>()
  for (const card of stackable.value) groups.set(card.controller, [...(groups.get(card.controller) ?? []), card])
  for (const [controller, list] of groups) {
    const size = fieldCardSize(controller)
    const spots = list.map(card => card.x !== undefined && card.y !== undefined ? { x: card.x, y: card.y } : fieldPosition(card.id))
      .filter(spot => spot !== undefined)
    const anchor = [...spots].sort((a, b) => a.y - b.y || a.x - b.x)[0]
    if (list.length < 2 || !size || !anchor) continue
    const maxX = Math.max(0, 100 - size.w)
    const maxY = Math.max(0, 100 - size.h)
    const count = list.length - 1
    // Close enough to stay on the battlefield, never so close that a name is hidden. Fanned out
    // (Settings), each card also lies a little right of the one beneath.
    const style = STACK_STEPS[stackStyle.value]
    const step = Math.max(size.h * style.y * 0.5, Math.min(size.h * style.y, (maxY - anchor.y) / count))
    const top = Math.max(0, Math.min(anchor.y, maxY - count * step))
    const stepX = Math.max(0, Math.min(size.w * style.x, (maxX - anchor.x) / count))
    const left = Math.max(0, Math.min(anchor.x, maxX - count * stepX))
    moveCards(list.map((card, index) => ({
      id: card.id,
      x: roundPercent(Math.min(maxX, left + index * stepX)),
      y: roundPercent(Math.min(maxY, top + index * step)),
    })), 'battlefield', { controller })
  }
}

// The selection bar opens centred under the selected cards on the battlefield, where there is
// room for it; otherwise it keeps its place above the hand. Followed every frame while cards are
// selected, so it moves with the board and the cards.
const selectionBar = ref<HTMLElement>()
const selectionSpot = ref<{ left: number, top: number }>()
let selectionFrame = 0
function placeSelectionBar() {
  selectionFrame = 0
  const bar = selectionBar.value
  const rects = bar && !pileSelected.value
    ? selectedCards.value.flatMap((card) => {
        const rect = viewport.value?.querySelector(`.seat__card[data-card-id="${CSS.escape(card.id)}"]`)?.getBoundingClientRect()
        return rect?.width ? [rect] : []
      })
    : []
  let spot: { left: number, top: number } | undefined
  if (bar && rects.length) {
    const left = Math.min(...rects.map(rect => rect.left))
    const right = Math.max(...rects.map(rect => rect.right))
    const top = Math.max(...rects.map(rect => rect.bottom)) + 8
    if (top + bar.offsetHeight <= window.innerHeight - 8) {
      spot = { left: Math.round(Math.max(8, Math.min(window.innerWidth - bar.offsetWidth - 8, (left + right - bar.offsetWidth) / 2))), top: Math.round(top) }
    }
  }
  if (spot?.left !== selectionSpot.value?.left || spot?.top !== selectionSpot.value?.top) selectionSpot.value = spot
  if (selectedCards.value.length) selectionFrame = requestAnimationFrame(placeSelectionBar)
}
watch(() => selectedCards.value.length > 0, (any) => {
  if (any && !selectionFrame) selectionFrame = requestAnimationFrame(placeSelectionBar)
  if (!any) selectionSpot.value = undefined
}, { flush: 'post' })
onBeforeUnmount(() => cancelAnimationFrame(selectionFrame))

// Taps every selected card, or untaps them all when they already are.
function tapSelected(tapped = selectedCards.value.some(card => !card.tapped)) {
  const entries = selectedCards.value.map(card => ({ id: card.id }))
  for (let index = 0; index < entries.length; index += 60) act({ type: 'tapMany', cards: entries.slice(index, index + 60), tapped })
}

// Where a battlefield card sits now, as a percentage of its battlefield's play area. On a
// mirrored seat the height is measured from the bottom, as the seat stores it.
function fieldPosition(id: string) {
  const element = viewport.value?.querySelector<HTMLElement>(`.seat__card[data-card-id="${CSS.escape(id)}"]`)
  const area = element?.closest<HTMLElement>('.seat__area')
  if (!element || !area) return undefined
  const rect = element.getBoundingClientRect()
  const bounds = area.getBoundingClientRect()
  const mirrored = area.classList.contains('seat__area--mirrored')
  return {
    x: (rect.left - bounds.left) / bounds.width * 100,
    y: (mirrored ? bounds.bottom - rect.bottom : rect.top - bounds.top) / bounds.height * 100,
  }
}

// ── Lands in a row ──────────────────────────────────────────────────────────

function roundPercent(value: number) {
  return Math.round(value * 100) / 100
}
// A player's lands in their row's order, left to right.
function landRow(player: string) {
  return landOrder(cards.value.filter(card => card.zone === 'battlefield' && card.controller === player && isLandCard(card)))
}
// A card's size in percent of a seat's play area, as the seat measures it.
function fieldCardSize(player: string) {
  const area = viewport.value?.querySelector<HTMLElement>(`.seat[data-seat="${CSS.escape(player)}"] .seat__area`)
  const probe = area?.querySelector<HTMLElement>('.seat__probe')
  return area?.offsetWidth && area.offsetHeight && probe
    ? { w: probe.offsetWidth / area.offsetWidth * 100, h: probe.offsetHeight / area.offsetHeight * 100 }
    : undefined
}
// Where a player's life tile lies on their play area as you see it, in percent like a card's
// place. Cards you put down keep off it.
function lifeBoxOf(player: string) {
  const seat = viewport.value?.querySelector<HTMLElement>(`.seat[data-seat="${CSS.escape(player)}"]`)
  const area = seat?.querySelector<HTMLElement>('.seat__area')
  const life = seat?.querySelector<HTMLElement>('.seat__life')
  return area && life ? boxOnArea(life.getBoundingClientRect(), area.getBoundingClientRect(), area.classList.contains('seat__area--mirrored')) : undefined
}
// Room below a player's row of lands, in percent of their play area's height. The HUD lies
// outside the table, so your own row keeps the same room as everyone else's.
function landBottom(_player: string) {
  return 2
}

// A land dropped on a row only takes its place in the order, counted from where it was let
// go (x, its left edge). Every land in the row then gets its exact place, so the order stays
// clean; in a row with lands you cannot move, it slips in between its neighbours instead.
function placeLand(card: TableCard, player: string, x: number, size: { w: number, h: number }) {
  const row = landRow(player)
  const shown = landSlots(row.length, size.w, size.h)
  const others = row.filter(entry => entry.id !== card.id)
  const index = others.filter(entry => shown[row.indexOf(entry)]!.x < x).length
  const slots = landSlots(others.length + 1, size.w, size.h, landBottom(player))
  if (others.every(mine)) {
    act({ type: 'move', id: card.id, zone: 'battlefield', controller: player, x: roundPercent(slots[index]!.x), y: roundPercent(slots[index]!.y) })
    const rest = others.map((entry, at) => {
      const slot = slots[at < index ? at : at + 1]!
      return { id: entry.id, x: roundPercent(slot.x), y: roundPercent(slot.y) }
    }).filter((entry, at) => entry.x !== others[at]!.x || entry.y !== others[at]!.y)
    if (rest.length) moveCards(rest, 'battlefield', { controller: player })
    return
  }
  const before = others[index - 1]?.x
  const after = others[index]?.x
  const key = before !== undefined && after !== undefined ? (before + after) / 2
    : before !== undefined ? before + 0.5
      : after !== undefined ? Math.max(0, after - 0.5)
        : slots[index]!.x
  act({ type: 'move', id: card.id, zone: 'battlefield', controller: player, x: key, y: roundPercent(slots[index]!.y) })
}

// ── Shift+S: sort your battlefield ──────────────────────────────────────────

// Kinds of permanent in the order they are laid out, nearest the opponents first. Kinds in one
// band share its rows, each kind kept together; every band starts a row of its own.
const SORT_KINDS = ['creature', 'planeswalker', 'battle', 'enchantment', 'artifact', 'other', 'land'] as const
type SortKind = typeof SORT_KINDS[number]
const SORT_BANDS: readonly SortKind[][] = [['creature'], ['planeswalker', 'battle', 'enchantment', 'artifact', 'other'], ['land']]
// How wide a tapped card lies, against its upright width: turned a quarter, so its height.
const TAPPED_SPAN = 1.397
// Tokens made by name have no type line: they count as creatures, but for these artifacts.
const ARTIFACT_TOKENS = new Set(['treasure', 'clue', 'food', 'blood', 'map', 'powerstone', 'gold', 'junk', 'shard', 'incubator', 'lander', 'mutagen'])

function sortKind(card: TableCard): SortKind {
  // The same lands as the automatic row: artifact lands too, but not land creatures.
  if (isLandCard(card)) return 'land'
  if (card.token && !card.faceDown && !card.typeLine) {
    return ARTIFACT_TOKENS.has((card.name ?? '').trim().toLowerCase()) ? 'artifact' : 'creature'
  }
  if (card.faceDown || !card.typeLine) return 'other'
  const faces = card.typeLine.split(' // ')
  const face = (card.transformed ? faces[1] : undefined) ?? faces[0]!
  const kind = (['creature', 'planeswalker', 'battle', 'artifact', 'enchantment'] as const)
    .find(type => new RegExp(`\\b${type}\\b`, 'i').test(face))
  return kind ?? 'other'
}

// Copies of one card that look alike on the table lie in one stack; a face-down card lies alone.
function stackKey(card: TableCard) {
  if (card.faceDown) return `down:${card.id}`
  return JSON.stringify([card.name, card.image, card.transformed, card.tapped, card.token, card.note ?? '', card.counters ?? []])
}

type SortStack = { kind: SortKind, cards: TableCard[], w: number, h: number, dx: number, dy: number, base: number }
type SortRegion = { left: number, top: number, width: number, height: number }

// One stack's footprint: each further copy lies a little lower and to the right of the one
// before, so every copy's name stays readable; a tall stack draws its copies closer together.
function sortStack(kind: SortKind, list: TableCard[], size: { w: number, h: number }): SortStack {
  const extra = list.length - 1
  const step = STACK_STEPS[stackStyle.value]
  const dx = extra ? Math.min(size.w * step.x, size.w * 0.45 / extra) : 0
  const dy = extra ? Math.min(size.h * step.y, size.h * 0.5 / extra) : 0
  const base = list[0]!.tapped ? size.w * TAPPED_SPAN : size.w
  return { kind, cards: list, w: base + extra * dx, h: size.h + extra * dy, dx, dy, base }
}

// Packs the stacks into rows that fill the region's width, a band's kinds one after the other,
// a little more room between two kinds than between two stacks. squeeze < 1 lets neighbours
// overlap when the cards would not fit otherwise.
function packRows(bands: SortStack[][], width: number, size: { w: number }, squeeze: number) {
  const gap = squeeze < 1 ? 0 : size.w * 0.14
  const kindGap = squeeze < 1 ? size.w * 0.05 : size.w * 0.3
  const rows: Array<{ items: Array<{ stack: SortStack, x: number }>, width: number, height: number }> = []
  for (const band of bands) {
    let row: typeof rows[number] | undefined
    let previous: SortKind | undefined
    for (const stack of band) {
      const last = row?.items.at(-1)
      // Where this stack starts beside the one before it.
      let x = last ? last.x + last.stack.w * squeeze + (previous === stack.kind ? gap : kindGap) : 0
      if (!row || (last && x + stack.w > width)) {
        row = { items: [], width: 0, height: 0 }
        rows.push(row)
        x = 0
      }
      row.items.push({ stack, x })
      row.width = x + stack.w
      row.height = Math.max(row.height, stack.h)
      previous = stack.kind
    }
  }
  return rows
}

// How tall rows stand together, with the least room between them.
function rowsHeight(rows: Array<{ height: number }>, size: { h: number }, gap = 0.05) {
  return rows.reduce((sum, row) => sum + row.height, 0) + size.h * gap * Math.max(0, rows.length - 1)
}

// Where every card goes: the rows are centred across the region and spread evenly down it.
// Layouts come roomiest first, every card on its own, then copies stacked: the first that fits
// is used. When even the last does not, neighbours overlap until it does. A row that would lie
// over the life tile (avoid) moves sideways beside it; blocked says one had no room there.
// With your snap grid, every row and every stack starts on a grid point: the rows packed from
// the region's top, each on the first grid point below the one before, then moved down together
// by whole grid steps to the middle. They never reach past the region's foot (above the row of
// lands): a layout must fit on the grid, and a row that still does not moves up instead.
type SortGrid = { step: number, gapX: number, gapY: number }
// Each row's top on the grid, packed from top.
function gridTops(rows: Array<{ height: number }>, top: number, size: { h: number }, grid: SortGrid) {
  let free = top
  return rows.map((row) => {
    const at = gridAfter(free, size.h, grid.gapY, grid.step)
    free = at + row.height + grid.gapY
    return at
  })
}
function rowsFit(rows: Array<{ height: number }>, region: SortRegion, size: { h: number }, grid?: SortGrid, gap = 0) {
  if (!grid) return rowsHeight(rows, size, gap) <= region.height
  if (!rows.length) return true
  const tops = gridTops(rows, region.top, size, grid)
  return tops.at(-1)! + rows.at(-1)!.height <= region.top + region.height + 1e-6
}
function arrangeStacks(layouts: SortStack[][][], region: SortRegion, size: { w: number, h: number }, avoid?: FieldBox, grid?: SortGrid) {
  const bands = layouts.find(option => rowsFit(packRows(option, region.width, size, 1), region, size, grid, 0.05)) ?? layouts.at(-1)!
  let rows = packRows(bands, region.width, size, 1)
  for (const squeeze of [0.8, 0.62, 0.48, 0.36]) {
    if (rowsFit(rows, region, size, grid)) break
    rows = packRows(bands, region.width, size, squeeze)
  }
  const total = rows.reduce((sum, row) => sum + row.height, 0)
  const spare = region.height - total
  const gap = rows.length > 1 ? Math.min(size.h * 0.18, spare / (rows.length - 1)) : 0
  let top = region.top + Math.max(0, (spare - gap * (rows.length - 1)) / 2)
  const foot = region.top + region.height
  let tops: number[] = []
  if (grid) {
    tops = gridTops(rows, region.top, size, grid)
    const used = rows.length ? tops.at(-1)! + rows.at(-1)!.height : region.top
    const cell = (size.h + grid.gapY) * grid.step
    const shift = Math.max(0, Math.floor((foot - used) / 2 / cell + 1e-6)) * cell
    tops = tops.map((at, index) => Math.max(region.top, Math.min(at + shift, gridBefore(foot - rows[index]!.height, size.h, grid.gapY, grid.step))))
  }
  const maxX = Math.max(0, 100 - size.w)
  const maxY = Math.max(0, 100 - size.h)
  const placed: Array<{ id: string, x: number, y: number }> = []
  let blocked = false
  for (const [index, row] of rows.entries()) {
    const rowTop = grid ? tops[index]! : top
    let left = region.left + (region.width - row.width) / 2
    if (avoid && rowTop < avoid.y1 && rowTop + row.height > avoid.y0 && left < avoid.x1 && left + row.width > avoid.x0) {
      // Beside the tile, on whichever side needs the smaller shift.
      const sides = [[region.left, avoid.x0], [avoid.x1, region.left + region.width]] as const
      const shifts = sides.filter(([from, to]) => to - from >= row.width)
        .map(([from, to]) => Math.min(to - row.width, Math.max(from, left)))
        .sort((a, b) => Math.abs(a - left) - Math.abs(b - left))
      if (shifts.length) left = shifts[0]!
      else blocked = true
    }
    // On a grid: the first place free beside the stack before.
    let freeX = -Infinity
    for (const { stack, x } of row.items) {
      const span = grid ? gridAfter(Math.max(left + x, freeX), size.w, grid.gapX, grid.step) : left + x
      freeX = span + stack.w + (grid?.gapX ?? 0)
      // A tapped card turns around its centre, so its upright box sits in the middle of its span.
      const start = span + (stack.base - size.w) / 2
      stack.cards.forEach((card, index) => placed.push({
        id: card.id,
        x: roundPercent(Math.min(maxX, Math.max(0, start + index * stack.dx))),
        y: roundPercent(Math.min(maxY, Math.max(0, rowTop + index * stack.dy))),
      }))
    }
    top += row.height + gap
  }
  return { placed, blocked }
}

// The layout of arrangeStacks, kept off the life tile: beside it where the rows allow, else
// in what is left of the region below it. When even that is too small the cards lie where the
// full region puts them, and the seat shows any that end up on the tile just clear of it.
function arrangeClear(layouts: SortStack[][][], region: SortRegion, size: { w: number, h: number }, avoid?: FieldBox, grid?: SortGrid) {
  const first = arrangeStacks(layouts, region, size, avoid, grid)
  if (!first.blocked || !avoid) return first.placed
  const top = Math.max(region.top, avoid.y1)
  const height = region.top + region.height - top
  if (height < size.h) return first.placed
  const below = arrangeStacks(layouts, { ...region, top, height }, size, avoid, grid)
  return below.blocked ? first.placed : below.placed
}

// ── Sorting a selection around the cards left out of it ─────────────────────

function boxesMeet(a: FieldBox, b: FieldBox) {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
}
// The box a battlefield card covers with its top left corner at spot: a tapped card turns
// around its centre, so it lies wider and lower than tall.
function cardBoxAt(card: TableCard, spot: { x: number, y: number }, size: { w: number, h: number }): FieldBox {
  if (!card.tapped) return { x0: spot.x, y0: spot.y, x1: spot.x + size.w, y1: spot.y + size.h }
  const w = size.w * TAPPED_SPAN
  const h = size.h / TAPPED_SPAN
  const cx = spot.x + size.w / 2
  const cy = spot.y + size.h / 2
  return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 }
}
// The place for a w × h block nearest to near (its middle) inside bounds and off every block,
// with how far it is from there; undefined when there is none. The nearest place touches an
// edge of a block or of the bounds in each direction, unless it lies right at near.
function freeSpot(w: number, h: number, near: { x: number, y: number }, bounds: SortRegion, blocks: FieldBox[]) {
  const maxLeft = bounds.left + bounds.width - w
  const maxTop = bounds.top + bounds.height - h
  if (maxLeft < bounds.left - 1e-6 || maxTop < bounds.top - 1e-6) return undefined
  const inX = (value: number) => Math.min(maxLeft, Math.max(bounds.left, value))
  const inY = (value: number) => Math.min(maxTop, Math.max(bounds.top, value))
  const lefts = new Set([near.x - w / 2, bounds.left, maxLeft, ...blocks.flatMap(block => [block.x1, block.x0 - w])].map(inX))
  const tops = new Set([near.y - h / 2, bounds.top, maxTop, ...blocks.flatMap(block => [block.y1, block.y0 - h])].map(inY))
  let best: { region: SortRegion, distance: number } | undefined
  for (const left of lefts) {
    for (const top of tops) {
      const distance = (left + w / 2 - near.x) ** 2 + (top + h / 2 - near.y) ** 2
      if (best && distance >= best.distance) continue
      const box = { x0: left, y0: top, x1: left + w, y1: top + h }
      if (blocks.some(block => boxesMeet(box, block))) continue
      best = { region: { left, top, width: w, height: h }, distance }
    }
  }
  return best
}

// Fallback when no free block is big enough: stacks go in rows from the top of bounds, each
// band starting a row, and a stack that would land on a block moves right past it, or onto the
// next row. Undefined when even the most stacked layout runs out of room.
function flowAround(layouts: SortStack[][][], bounds: SortRegion, size: { w: number, h: number }, blocks: FieldBox[], grid?: SortGrid) {
  const right = bounds.left + bounds.width
  const foot = bounds.top + bounds.height
  const gapX = grid?.gapX ?? size.w * 0.14
  const gapY = grid?.gapY ?? size.h * 0.12
  const snapY = (value: number) => grid ? gridAfter(value, size.h, grid.gapY, grid.step) : value
  const maxX = Math.max(0, 100 - size.w)
  const maxY = Math.max(0, 100 - size.h)
  layouts: for (const option of layouts) {
    const placed: Array<{ id: string, x: number, y: number }> = []
    let rowTop = snapY(bounds.top)
    let rowHeight = 0
    let x = bounds.left
    const nextRow = () => {
      // An empty row was blocked all along: look a little lower.
      const next = snapY(rowTop + (rowHeight ? rowHeight + gapY : size.h * 0.25))
      if (next <= rowTop + 1e-6) return false
      rowTop = next
      rowHeight = 0
      x = bounds.left
      return true
    }
    for (const [index, band] of option.entries()) {
      if (index && rowHeight && !nextRow()) continue layouts
      for (const stack of band) {
        for (;;) {
          if (rowTop + stack.h > foot + 1e-6) continue layouts
          const at = grid ? gridAfter(x, size.w, grid.gapX, grid.step) : x
          if (at < x - 1e-6 || at + stack.w > right + 1e-6) {
            if (!nextRow()) continue layouts
            continue
          }
          const box = { x0: at, y0: rowTop, x1: at + stack.w, y1: rowTop + stack.h }
          const hit = blocks.filter(block => boxesMeet(box, block))
          if (hit.length) {
            x = Math.max(...hit.map(block => block.x1))
            continue
          }
          const start = at + (stack.base - size.w) / 2
          stack.cards.forEach((card, copy) => placed.push({
            id: card.id,
            x: roundPercent(Math.min(maxX, Math.max(0, start + copy * stack.dx))),
            y: roundPercent(Math.min(maxY, Math.max(0, rowTop + copy * stack.dy))),
          }))
          x = at + stack.w + gapX
          rowHeight = Math.max(rowHeight, stack.h)
          break
        }
      }
    }
    return placed
  }
  return undefined
}

// Lays the stacks out off the obstacles (the cards left out of a selection, the life tile):
// in the free block nearest to near that holds them, roomiest layout first, each tried wide and
// in one row, then narrower; else in rows flowing around them. Undefined when nothing fits.
function arrangeAround(layouts: SortStack[][][], bounds: SortRegion, near: { x: number, y: number }, size: { w: number, h: number }, obstacles: FieldBox[], byId: Map<string, TableCard>, grid?: SortGrid) {
  const mx = size.w * 0.07
  const my = size.h * 0.05
  const blocks = obstacles.map(box => ({ x0: box.x0 - mx, y0: box.y0 - my, x1: box.x1 + mx, y1: box.y1 + my }))
  // A layout counts only if none of its cards ends up on an obstacle (a grid can shift them).
  const clear = (placed: Array<{ id: string, x: number, y: number }>) => placed.every((move) => {
    const card = byId.get(move.id)
    if (!card) return true
    const box = cardBoxAt(card, move, size)
    const inner = { x0: box.x0 + 0.02, y0: box.y0 + 0.02, x1: box.x1 - 0.02, y1: box.y1 - 0.02 }
    return obstacles.every(obstacle => !boxesMeet(inner, obstacle))
  })
  for (const option of layouts) {
    const widest = Math.max(...option.flat().map(stack => stack.w))
    const oneRow = Math.max(...option.map(band => packRows([band], Infinity, size, 1)[0]?.width ?? 0))
    // Each step narrower counts as half a card's height further away, so a kind keeps to one
    // row unless that row only fits much further off.
    let best: { region: SortRegion, score: number } | undefined
    for (const [index, share] of [1, 0.75, 0.5, 0.34, 0.25].entries()) {
      const rows = packRows(option, Math.min(bounds.width, Math.max(widest, oneRow * share)), size, 1)
      // On a snap grid a step more each way, so the rows and stacks can move onto grid points.
      const width = Math.max(...rows.map(row => row.width)) + 1e-6 + (grid ? (size.w + grid.gapX) * grid.step : 0)
      const height = rowsHeight(rows, size, 0.18) + (grid ? (size.h + grid.gapY) * grid.step : 0)
      const spot = freeSpot(width, height, near, bounds, blocks)
      const score = spot ? Math.sqrt(spot.distance) + index * size.h * 0.5 : Infinity
      if (spot && (!best || score < best.score)) best = { region: spot.region, score }
    }
    if (!best) continue
    const placed = arrangeStacks([option], best.region, size, undefined, grid).placed
    if (clear(placed)) return placed
  }
  return flowAround(layouts, bounds, size, blocks, grid)
}

// Lays out your battlefield by kind: creatures nearest the opponents, then planeswalkers,
// battles, enchantments, artifacts and the rest, then lands placed by hand. Copies of a card
// lie side by side, stacked once room runs short. With cards selected, only those are sorted,
// around where they lie now and off the cards left out, which stay put; lands in the automatic
// row keep the row, and are only put in order by name.
function sortField() {
  const player = you.value
  const size = fieldCardSize(player)
  const seat = players.value.find(entry => entry.key === player)
  if (!size || !seat || !canPlay.value) return
  const autoLands = !seat.manualLands
  const avoid = lifeBoxOf(player)
  // Your snap grid (Settings), with the same gaps as when you drop a card: size.h is 1.397 card
  // widths in pixels, as a share of the area's height.
  const grid = snapGrid.value ? { step: snapGrid.value, gapX: size.w * SNAP_GAP_X, gapY: size.h * SNAP_GAP / 1.397 } : undefined
  const field = cards.value.filter(card => card.zone === 'battlefield' && card.controller === player && mine(card))
  const picked = field.filter(card => selected.value.has(card.id))
  const sorting = selected.value.size ? picked : field
  if (!sorting.length) return

  const rowLands = autoLands ? sorting.filter(card => isLandCard(card)) : []
  const loose = sorting.filter(card => !rowLands.includes(card))
  const moves: Array<{ id: string, x: number, y: number }> = []

  // The automatic row: alike lands side by side, sorted by name, in the row's own places.
  if (rowLands.length) {
    const row = landRow(player)
    const order = new Map(row.map((card, index) => [card.id, index]))
    const byName = (a: TableCard, b: TableCard) => (a.name ?? '').localeCompare(b.name ?? '') || order.get(a.id)! - order.get(b.id)!
    const sortedLands = [...rowLands].sort(byName)
    // A selection only trades places among its own lands.
    const spots = rowLands.map(card => order.get(card.id)!).sort((a, b) => a - b)
    const next = [...row]
    sortedLands.forEach((card, index) => { next[spots[index]!] = card })
    if (next.every(mine)) {
      const slots = landSlots(next.length, size.w, size.h, landBottom(player))
      next.forEach((card, index) => moves.push({ id: card.id, x: roundPercent(slots[index]!.x), y: roundPercent(slots[index]!.y) }))
    }
  }

  if (loose.length) {
    const stacks = new Map<string, TableCard[]>()
    for (const card of loose) {
      const key = `${sortKind(card)}\n${stackKey(card)}`
      stacks.set(key, [...(stacks.get(key) ?? []), card])
    }
    const rank = (stack: SortStack) => stack.cards[0]!.commander ? 0 : stack.cards[0]!.token ? 2 : 1
    const all = [...stacks].map(([key, list]) => sortStack(key.split('\n')[0] as SortKind, list, size))
      .sort((a, b) => SORT_KINDS.indexOf(a.kind) - SORT_KINDS.indexOf(b.kind) || rank(a) - rank(b)
        || (a.cards[0]!.name ?? '').localeCompare(b.cards[0]!.name ?? '') || Number(a.cards[0]!.tapped) - Number(b.cards[0]!.tapped))
    const bands = SORT_BANDS.map(band => all.filter(stack => band.includes(stack.kind))).filter(band => band.length)
    // Copies lie side by side while there is room. As it runs short they gather in small stacks,
    // then bigger ones, each copy group split evenly, until one stack holds them all.
    const piles = (most: number) => bands.map(band => band.flatMap((stack) => {
      const count = Math.ceil(stack.cards.length / most)
      if (count === 1) return [stack]
      return Array.from({ length: count }, (_, index) => sortStack(stack.kind, stack.cards.filter((__, at) => at % count === index), size))
    }))
    const separate = piles(1)
    const layouts = [separate, ...[2, 3, 4, 6, 10].map(piles), bands]

    // The whole battlefield fills everything above the row of lands; a selection keeps to where
    // it lies, grown around its middle as far as its cards need.
    const floor = autoLands
      ? Math.max(size.h, 100 - size.h - landBottom(player) - size.h * 0.12)
      : 100 - Math.max(1, landBottom(player) - 1)
    const bounds = { left: 1, top: 1, width: 98, height: floor - 1 }
    let region = bounds
    let near = { x: 50, y: floor / 2 }
    if (selected.value.size) {
      const spots = loose.map(card => card.x !== undefined && card.y !== undefined ? { x: card.x, y: card.y } : fieldPosition(card.id)).filter(spot => spot !== undefined)
      if (spots.length) {
        const left = Math.min(...spots.map(spot => spot.x))
        const top = Math.min(...spots.map(spot => spot.y))
        const right = Math.max(...spots.map(spot => spot.x)) + size.w
        const bottom = Math.max(...spots.map(spot => spot.y)) + size.h
        const oneRow = Math.max(...separate.map(band => packRows([band], Infinity, size, 1)[0]?.width ?? 0))
        const width = Math.min(98, Math.max(right - left, oneRow))
        const rows = packRows(separate, width, size, 1)
        const needed = rowsHeight(rows, size, 0.18)
        const height = Math.min(floor - 1, Math.max(bottom - top, needed))
        const middle = { x: (left + right) / 2, y: (top + bottom) / 2 }
        near = middle
        region = {
          left: Math.min(99 - width, Math.max(1, middle.x - width / 2)),
          top: Math.min(floor - height, Math.max(1, middle.y - height / 2)),
          width, height,
        }
      }
    }
    // Lands placed by hand line up along your edge on a full sort, everything else above them.
    const isLand = (band: SortStack[]) => band[0]!.kind === 'land'
    // Cards left out of a selection stay where they are, and the sorted ones keep off them
    // (and off the life tile), as near to where they lay as there is room.
    const sortingIds = new Set(sorting.map(card => card.id))
    const others = selected.value.size
      ? cards.value.filter(card => card.zone === 'battlefield' && card.controller === player && !sortingIds.has(card.id) && !(autoLands && isLandCard(card)))
      : []
    const obstacles = others.flatMap((card) => {
      const spot = card.x !== undefined && card.y !== undefined ? { x: card.x, y: card.y } : fieldPosition(card.id)
      return spot ? [cardBoxAt(card, spot, size)] : []
    })
    const around = obstacles.length
      ? arrangeAround(layouts, bounds, near, size, avoid ? [...obstacles, avoid] : obstacles, new Map(loose.map(card => [card.id, card])), grid)
      : undefined
    if (around) {
      moves.push(...around)
    } else if (!selected.value.size && bands.some(isLand) && bands.length > 1) {
      // The lands take what they need, up to half the height: side by side if that fits.
      const landLayouts = layouts.map(option => option.filter(isLand))
      const half = region.height / 2
      const landRows = landLayouts.map(option => packRows(option, region.width, size, 1))
      const rows = landRows.find(option => rowsHeight(option, size, 0.18) <= half) ?? landRows.at(-1)!
      const height = Math.min(half, rowsHeight(rows, size, 0.18))
      const above = { ...region, height: region.height - height - size.h * 0.15 }
      moves.push(...arrangeClear(layouts.map(option => option.filter(band => !isLand(band))), above, size, avoid, grid))
      moves.push(...arrangeClear(landLayouts, { ...region, top: region.top + region.height - height, height }, size, avoid, grid))
    } else {
      moves.push(...arrangeClear(layouts, region, size, avoid, grid))
    }
  }

  const now = new Map(field.map(card => [card.id, card]))
  const changed = moves.filter(move => now.get(move.id)?.x !== move.x || now.get(move.id)?.y !== move.y)
  if (changed.length) moveCards(changed, 'battlefield', { controller: player })
}

// Fan the hand out along a shallow arc: wider and steeper the more cards you hold.
const fan = computed(() => fanOut(hand.value))
function fanOut(list: TableCard[]) {
  return list.map((card, index) => ({ card, style: fanStyle(index, list.length) }))
}
function fanStyle(index: number, count: number) {
  const spread = Math.min(16, count * 2.5)
  const overlap = Math.min(0.62, Math.max(0.1, 0.1 + (count - 4) * 0.055))
  const t = count > 1 ? (index - (count - 1) / 2) / ((count - 1) / 2) : 0
  return {
    '--angle': `${(t * spread).toFixed(2)}deg`,
    '--drop': (t * t * spread / 16 * 0.14).toFixed(3),
    '--overlap': overlap.toFixed(3),
  }
}

// Carrying one of your cards over your hand opens a dashed golden slot in the fan where it
// would land (handInsert: its place among the cards still shown). A card picked up from the
// hand gives up its own place meanwhile; it stays in the page, only hidden, because a dragged
// element that leaves the page ends the drag without a dragend.
const handInsert = ref<number>()
type FanSlot =
  | { key: string, gap: true, lifted: false, style: Record<string, string> }
  | { key: string, gap: false, lifted: boolean, card: TableCard, style: Record<string, string> }
const fanSlots = computed<FanSlot[]>(() => {
  const at = handInsert.value
  const lifted = at === undefined ? undefined : dragging.value?.id
  const row: FanSlot[] = hand.value.map(card => ({ key: card.id, gap: false, lifted: card.id === lifted, card, style: {} }))
  if (at !== undefined) {
    let seen = 0
    let place = row.length
    for (const [index, slot] of row.entries()) {
      if (slot.lifted) continue
      if (seen++ === at) {
        place = index
        break
      }
    }
    row.splice(place, 0, { key: 'hand-gap', gap: true, lifted: false, style: {} })
  }
  const shown = row.filter(slot => !slot.lifted)
  shown.forEach((slot, index) => { slot.style = fanStyle(index, shown.length) })
  return row
})
function handDropIndex() {
  const card = dragging.value
  // Only where a drop puts the card in its place: one card of your own, not a selection or your library's top.
  // An empty hand has no order to find a place in.
  if (!card || card.id === LIBRARY_TOP || dragGroup.length || randomDiscard.value || !hand.value.length || card.owner !== you.value || !editable(card)) return undefined
  const over = document.elementFromPoint(pointer.x, pointer.y)
  if (!over || !hudEl.value?.contains(over)) return undefined
  return handIndexAt(pointer.x, card.id)
}

// The wheel over your hand makes all its cards larger or smaller, on your screen only, and a
// middle click there puts them back to their usual size. The fan grows upwards over your
// battlefield rather than pushing the board aside. Kept for every game in this browser.
const HAND_SCALE_KEY = 'lcl-hand-scale'
const HAND_SCALE_MIN = 0.6
const HAND_SCALE_MAX = 2.4
const handScale = ref(1)
onMounted(() => {
  const saved = Number(localStorage.getItem(HAND_SCALE_KEY))
  if (Number.isFinite(saved) && saved > 0) handScale.value = Math.min(HAND_SCALE_MAX, Math.max(HAND_SCALE_MIN, saved))
})
watch(handScale, (scale) => {
  try {
    if (scale === 1) localStorage.removeItem(HAND_SCALE_KEY)
    else localStorage.setItem(HAND_SCALE_KEY, String(scale))
  } catch {
    // Storage blocked: the size still holds until the page reloads.
  }
})
function scaleHand(event: WheelEvent) {
  if (!event.deltaY) return
  event.preventDefault()
  const next = handScale.value * Math.exp(-event.deltaY * 0.0014)
  const before = handScale.value
  handScale.value = Math.round(Math.min(HAND_SCALE_MAX, Math.max(HAND_SCALE_MIN, next)) * 1000) / 1000
  // Zoomed all the way up just now (unlock GANGBANG STYLE?, server/api/unlocks/gangban.post.ts).
  // Not a size kept from before: that was reached by a zoom of its own. Asked once per page load.
  if (before < HAND_SCALE_MAX && handScale.value === HAND_SCALE_MAX && !handZoomClaimed && !isUnlockFound('gangban')) {
    handZoomClaimed = true
    void $fetch('/api/unlocks/gangban', { method: 'POST' }).catch(() => { handZoomClaimed = false })
  }
}
let handZoomClaimed = false
function resetHandScale() {
  handScale.value = 1
}

// A big hand squeezes together so it always fits its column, and Pass turn beside it stays
// on screen: --fit-overlap is the least overlap that makes every card fit.
const handFan = ref<HTMLElement>()
const fanRoom = ref(0)
const fanCardWidth = ref(0)
let fanObserver: ResizeObserver | undefined
function measureFan() {
  const element = handFan.value
  if (!element) return
  fanRoom.value = element.clientWidth
  const slot = element.querySelector<HTMLElement>('.hand-fan__slot')
  if (slot?.offsetWidth) fanCardWidth.value = slot.offsetWidth
}
watch(handFan, (element) => {
  fanObserver?.disconnect()
  if (!element) return
  fanObserver = new ResizeObserver(measureFan)
  fanObserver.observe(element)
  measureFan()
})
watch(() => hand.value.length, () => nextTick(measureFan))
onBeforeUnmount(() => fanObserver?.disconnect())
const fitOverlap = computed(() => {
  const count = fanSlots.value.filter(slot => !slot.lifted).length
  const width = fanCardWidth.value
  if (count < 2 || !width || !fanRoom.value) return 0
  // Leave room for the outer cards' tilt and for a hovered card growing. A resized hand has
  // the column's width in its own, scaled units.
  const room = fanRoom.value / handScale.value - width * 0.6
  return Math.min(0.92, Math.max(0, (count * width - room) / ((count - 1) * width)))
})

// ── Dragging cards ──────────────────────────────────────────────────────────

const dragging = shallowRef<TableCard>()
// After a drag, hover effects stay off until the pointer moves again: browsers keep the
// picked-up card "hovered" when a drag is cancelled, which left it raised in the fan.
const settling = ref(false)
// The selection travels with a dragged card that belongs to it.
let dragGroup: string[] = []
// Every card being carried, the picked-up one and the rest of its selection: all dimmed where they lie.
const carrying = shallowRef<ReadonlySet<string>>(new Set())
// Cards carried by you or by the others, dimmed the same way.
const liftedCards = computed<ReadonlySet<string>>(() => carrying.value.size ? new Set([...carrying.value, ...remoteLifted.value]) : remoteLifted.value)
// Where on the card the pointer picked it up, as a fraction of its size.
const grab = { x: 0.5, y: 0.5 }
function startDrag(card: TableCard, event: DragEvent) {
  // Any spell on the stack can be picked up, to put it in another place on the stack.
  if (!canPlay.value || !editable(card) || !event.dataTransfer || (randomDiscard.value && card.zone === 'hand')) return event.preventDefault()
  closeMenu()
  dragging.value = card
  dragGroup = selected.value.has(card.id) && selected.value.size > 1 ? [...selected.value] : []
  if (!dragGroup.length && card.zone === 'battlefield') clearSelection()
  carrying.value = new Set([card.id, ...dragGroup])
  const target = event.target as HTMLElement
  const rect = target.getBoundingClientRect()
  grab.x = rect.width ? (event.clientX - rect.left) / rect.width : 0.5
  grab.y = rect.height ? (event.clientY - rect.top) / rect.height : 0.5
  const cardEl = target.closest<HTMLElement>('.table-card') ?? target
  if (card.tapped) grabTurned(cardEl, event)
  event.dataTransfer.setData('text/plain', 'Commander card')
  event.dataTransfer.effectAllowed = 'move'
  // The page draws the carried cards itself (turned if tapped), so they can shrink onto a pile:
  // the rest of a selection travels along, each where it lies from the picked-up card.
  const byId = new Map(cards.value.map(entry => [entry.id, entry]))
  const others = dragGroup.flatMap((id) => {
    const el = id === card.id ? null : document.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(id)}"]`)
    const shown = el?.matches('.table-card') ? el : el?.querySelector<HTMLElement>('.table-card')
    return shown ? [{ el: shown, turned: Boolean(byId.get(id)?.tapped) }] : []
  })
  dragGhost.start(cardEl, event, card.tapped, others)
  cursorShare.now()
}

// A tapped card's grab point is counted on the upright card it lands as, around the same centre.
function grabTurned(el: HTMLElement, event: DragEvent) {
  const rect = el.getBoundingClientRect()
  const width = el.offsetWidth
  const height = el.offsetHeight
  const transform = getComputedStyle(el).transform
  if (!width || !height || !transform || transform === 'none') return
  const { a, c } = new DOMMatrix(transform)
  // The camera's zoom, from how big the turned card is on screen against its own size.
  const zoom = rect.width / (Math.abs(a) * width + Math.abs(c) * height) || 1
  const upright = { width: width * zoom, height: height * zoom }
  grab.x = 0.5 + (event.clientX - (rect.left + rect.width / 2)) / upright.width
  grab.y = 0.5 + (event.clientY - (rect.top + rect.height / 2)) / upright.height
}

// Carried over your graveyard or exile, or a commander over your command zone, the card
// shrinks onto the pile it will land in, and the pile lights up: only where a drop counts.
const SNAP_ZONES: readonly PlayZone[] = ['graveyard', 'exile', 'command']
const dragGhost = useDragGhost({
  viewport: () => viewport.value,
  snapsTo(zoneEl, seat) {
    const card = dragging.value
    const zone = zoneEl.dataset.zone as PlayZone
    return Boolean(card && editable(card) && SNAP_ZONES.includes(zone) && zone !== card.zone && seat === card.owner
      && (zone !== 'command' || card.commander))
  },
})

// ── Live cursors ────────────────────────────────────────────────────────────

// Everyone at the table sees where the others point and the cards they carry. A card from
// your hand, library or scry travels face down until it lands.
const PUBLIC_ZONES: readonly PlayZone[] = ['battlefield', 'graveyard', 'exile', 'command', 'stack', 'highlight']
const cursorLayer = ref<{ receive: (event: Extract<PlayEvent, { type: 'cursor' }>) => void, clear: () => void }>()
const cursorShare = useCursorShare({
  send,
  enabled: () => Boolean(state.value && connected.value && !spectating.value),
  you: () => you.value,
  drag() {
    const card = dragging.value
    if (!card) return undefined
    const open = card.id !== LIBRARY_TOP && !card.faceDown && PUBLIC_ZONES.includes(card.zone)
    const round = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 1000) / 1000
    return { ...(open ? { id: card.id } : {}), gx: round(grab.x), gy: round(grab.y) }
  },
})
// Cards others are carrying, and cards just dropped by anyone: they land without gliding.
const remoteLifted = shallowRef<ReadonlySet<string>>(new Set())
const landing = shallowRef<ReadonlySet<string>>(new Set())
let landingTimer: ReturnType<typeof setTimeout> | undefined
const stillCards = computed<ReadonlySet<string>>(() => landing.value.size
  ? new Set([...landing.value, ...remoteLifted.value])
  : remoteLifted.value)

// The middle of the table takes a dragged card into your highlight zone, and on wide screens
// the scry zone opens into a box to drop cards in. Neither shows as soon as a drag starts: only
// once the card comes near (within about the zone's own height). Once shown, a zone stays until
// the card is a little further away again, so it does not flicker at the edge.
const highlightOver = ref(false)
const highlightDrop = ref<HTMLElement>()
const highlightNear = ref(false)
// The room the open scry box takes (wide screens only; no size otherwise).
const lookReach = ref<HTMLElement>()
const lookNear = ref(false)
function dragNear(el: HTMLElement | undefined, was: boolean) {
  const box = dragging.value ? el?.getBoundingClientRect() : undefined
  if (!box?.width) return false
  const dx = Math.max(box.left - pointer.x, 0, pointer.x - box.right)
  const dy = Math.max(box.top - pointer.y, 0, pointer.y - box.bottom)
  return Math.hypot(dx, dy) <= box.height * (was ? 1.3 : 0.9)
}
watch(() => dragging.value ? `${pointer.x},${pointer.y}` : '', () => {
  highlightNear.value = dragNear(highlightDrop.value, highlightNear.value)
  lookNear.value = dragNear(lookReach.value, lookNear.value)
  handInsert.value = handDropIndex()
})
// The highlight zone lies on the table, but keeps a middling size on screen however far the
// table is zoomed: it only grows with the table between 55% and 75%.
const highlightScale = computed(() => Math.min(0.75, Math.max(0.55, camera.zoom)) / camera.zoom)

// Dropped somewhere that takes no cards, or cancelled with Esc: everything returns to how it was.
function endDrag() {
  highlightOver.value = false
  handInsert.value = undefined
  dragGhost.stop()
  dragging.value = undefined
  dragGroup = []
  carrying.value = new Set()
  hoveredId.value = ''
  settling.value = true
}

// Dragging your library moves its top card without revealing it first.
function startTopDrag(event: DragEvent) {
  if (!state.value || state.value.bottomRemaining) return event.preventDefault()
  startDrag({
    id: LIBRARY_TOP, owner: you.value, controller: you.value, zone: 'library',
    tapped: false, faceDown: false, transformed: false,
  }, event)
}

function drop(event: DragEvent, zone: PlayZone, player?: string) {
  const card = dragging.value
  if (card) {
    // The card appears where you let go of it, without gliding there from where it was; the
    // rest of a dragged selection glides after it.
    clearTimeout(landingTimer)
    landing.value = new Set([card.id])
    landingTimer = setTimeout(() => { landing.value = new Set() }, 1500)
  }
  dropCard(event, zone, player)
  // Sent after the move, so the table moves the card before the others' carried copy disappears.
  cursorShare.now()
}

function dropCard(event: DragEvent, zone: PlayZone, player?: string) {
  const card = dragging.value
  const group = dragGroup
  const handAt = handInsert.value
  endDrag()
  if (!card) return
  // Dropped on the stack it came from: it takes the place it was dropped on.
  if (zone === 'stack' && card.zone === 'stack') {
    if ((event.currentTarget as HTMLElement).classList.contains('stack-rail')) placeOnStack(card, stackIndexAt(event.clientY, card.id))
    return
  }
  // Someone else's spell goes anywhere but into your highlight zone (to its owner's piles, below).
  if (!editable(card) || (zone === 'highlight' && !mine(card))) return
  // A selection goes to each card's owner's pile, wherever it is dropped.
  if (group.length && zone !== 'battlefield') return moveSelected(zone)
  if (player && zone !== 'battlefield' && zone !== 'highlight' && player !== card.owner) return
  // Dropped on the hand: it takes the place in the fan it was dropped on.
  if (zone === 'hand' && card.id !== LIBRARY_TOP) {
    // Where the golden slot showed it would go.
    placeInHand(card.id, handAt ?? handIndexAt(event.clientX, card.id))
    if (card.zone === 'hand') return
  }
  if (zone === 'battlefield') {
    // Dropped on the battlefield, or on the life tile that lies over it.
    const field = event.currentTarget as HTMLElement
    const area = field.querySelector<HTMLElement>('.seat__area') ?? field.closest('.seat')?.querySelector<HTMLElement>('.seat__area') ?? field
    const bounds = area.getBoundingClientRect()
    const mirrored = area.classList.contains('seat__area--mirrored')
    // Measured on screen, so the size already includes the zoom.
    const probe = area.querySelector<HTMLElement>('.seat__probe')?.getBoundingClientRect()
    const width = probe?.width || 70 * camera.zoom
    const height = probe?.height || 98 * camera.zoom
    // A card may go right up to every edge of the play area, but no further.
    const maxX = Math.max(0, 100 - width / bounds.width * 100)
    const maxY = Math.max(0, 100 - height / bounds.height * 100)
    const fitX = (value: number) => Math.min(maxX, Math.max(0, value))
    const fitY = (value: number) => Math.min(maxY, Math.max(0, value))
    const x = (event.clientX - bounds.left - grab.x * width) / bounds.width * 100
    // A mirrored seat counts from its bottom edge to the card's bottom edge.
    const y = (mirrored
      ? bounds.bottom - (event.clientY + (1 - grab.y) * height)
      : event.clientY - bounds.top - grab.y * height) / bounds.height * 100
    const size = { w: width / bounds.width * 100, h: height / bounds.height * 100 }
    // Your snap grid (Settings): the card's corner goes to the nearest point of it. The grid
    // keeps a gap between cards and from the edges: room for a tapped card across, a few pixels down.
    const step = snapGrid.value
    const gapX = size.w * SNAP_GAP_X
    const gapY = size.w * SNAP_GAP * bounds.width / bounds.height
    const gx = step ? onGrid(x, size.w, gapX, step) : x
    const gy = step ? onGrid(y, size.h, gapY, step) : y
    const life = lifeBoxOf(player ?? you.value)
    const anchor = group.length ? fieldPosition(card.id) : undefined
    // A selected graveyard or exile has no layout to keep: it fans out from where it was let go,
    // the card in hand first. Anything already on the battlefield stays where it is.
    if (group.length && !anchor) {
      const byId = new Map(cards.value.map(entry => [entry.id, entry]))
      const ids = [card.id, ...group.filter(id => id !== card.id)].filter(id => byId.get(id) && byId.get(id)!.zone !== 'battlefield')
      moveCards(clearAllOfBox(fanOnField(ids, fitX(gx), fitY(gy), size), size, life), zone, { controller: player })
      return
    }
    if (anchor) {
      // The whole selection moves by the same offset, keeping its layout.
      const tapped = new Set(cards.value.filter(entry => entry.zone === 'battlefield' && entry.tapped).map(entry => entry.id))
      moveCards(clearAllOfBox(group.flatMap((id) => {
        const from = fieldPosition(id)
        return from ? [{ id, x: fitX(from.x + gx - anchor.x), y: fitY(from.y + gy - anchor.y) }] : []
      }), size, life, id => tapped.has(id)), zone, { controller: player })
      return
    }
    // A land on a row of lands placed by themselves snaps into the row.
    const seat = players.value.find(entry => entry.key === (player ?? you.value))
    if (seat && !seat.manualLands && isLandCard({ ...card, transformed: card.zone === 'battlefield' && card.transformed })) {
      return placeLand(card, seat.key, x, size)
    }
    // Let go on top of another card, it stacks a little lower; over the life tile, it lands
    // just clear of it.
    const stacked = stackOn({ x: fitX(gx), y: fitY(gy) }, size, card.id, player ?? you.value, maxX, maxY)
    const spot = clearOfBox(stacked, size, life, card.zone === 'battlefield' && card.tapped)
    act({ type: 'move', id: card.id, zone, controller: player, x: spot.x, y: spot.y })
  } else {
    act({ type: 'move', zone, id: card.id, bottom: zone === 'library' && Boolean(state.value?.bottomRemaining) })
  }
}

// The gap a snap grid keeps between cards and from the play area's edges, in card widths: down,
// a few pixels; across, half of what a tapped card sticks out past an upright one, so a tapped
// card between two upright neighbours (or by the edge) just touches them.
const SNAP_GAP = 0.06
const SNAP_GAP_X = (1.397 - 1) / 2

// The nearest grid point to a card's corner along one side of the play area, in percent: one gap
// in from the edge, then every card plus gap (or the chosen part of that), never so far that the
// card would come closer than a gap to the other edge.
function onGrid(value: number, card: number, gap: number, step: number) {
  const cell = (card + gap) * step
  const last = Math.max(0, Math.floor((100 - card - 2 * gap) / cell))
  return gap + Math.min(last, Math.max(0, Math.round((value - gap) / cell))) * cell
}

// The first grid point at or after value (see onGrid), never past the last one.
function gridAfter(value: number, card: number, gap: number, step: number) {
  const cell = (card + gap) * step
  const last = Math.max(0, Math.floor((100 - card - 2 * gap) / cell))
  return gap + Math.min(last, Math.max(0, Math.ceil((value - gap) / cell - 1e-6))) * cell
}

// The last grid point at or before value (see onGrid), never before the first one.
function gridBefore(value: number, card: number, gap: number, step: number) {
  const cell = (card + gap) * step
  const last = Math.max(0, Math.floor((100 - card - 2 * gap) / cell))
  return gap + Math.min(last, Math.max(0, Math.floor((value - gap) / cell + 1e-6))) * cell
}

// A card let go on top of another on the battlefield (a snap grid makes that exact) lies a little
// lower, so the top of the one beneath, with its name, still shows; hovering or clicking that
// strip brings it up as usual. On a pile it goes past each card; at the foot of the play area
// it steps right instead. Positions and size are percentages of the play area.
function stackOn(spot: { x: number, y: number }, size: { w: number, h: number }, id: string, controller: string, maxX: number, maxY: number) {
  const beneath = cards.value.filter(entry => entry.zone === 'battlefield' && entry.controller === controller && entry.id !== id
    && typeof entry.x === 'number' && typeof entry.y === 'number')
  const style = STACK_STEPS[stackStyle.value]
  const stepY = size.h * style.y
  const fanX = size.w * style.x
  const stepX = size.w * 0.2
  let { x, y } = spot
  for (let count = 0; count < 20; count++) {
    const covered = beneath.some(entry => Math.abs(entry.x! - x) < Math.max(size.w * 0.3, fanX * 0.6) && Math.abs(entry.y! - y) < stepY * 0.6)
    if (!covered) break
    if (y + stepY <= maxY) {
      y += stepY
      x = Math.min(maxX, x + fanX)
    } else if (x + stepX <= maxX) x += stepX
    else break
  }
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }
}

// ── Card menu, inspection, copies and tokens ────────────────────────────────

const menu = ref({ id: '', x: 0, y: 0 })
const hoveredId = ref('')
const alt = ref(false)
const counterName = ref('')
const note = ref('')
// Opening "Edit note" puts the cursor in the note, after what it says already.
function focusNote(event: Event) {
  const section = event.currentTarget as HTMLDetailsElement
  const field = section.open ? section.querySelector('textarea') : null
  if (!field) return
  field.focus()
  field.setSelectionRange(field.value.length, field.value.length)
}
const tokenOpen = ref(false)
const tokenName = ref('')
const tokenNote = ref('')
const libraryFilter = ref('')
// While you search it; a card you just took out has left it already.
const library = computed(() => {
  const list = state.value?.library
  const pending = pendingMoves.value
  return list && pending.size ? list.filter(card => (pending.get(card.id)?.zone ?? 'library') === 'library') : list
})

// One panel lists a pile in order, top card first: your library while you search
// it, or anyone's graveyard or exile.
type ViewedZone = 'graveyard' | 'exile' | 'library'
const viewing = ref<{ zone: Exclude<ViewedZone, 'library'>, player: string }>()

function view(zone: ViewedZone, player: string) {
  libraryFilter.value = ''
  if (zone === 'library') {
    viewing.value = undefined
    if (player === you.value && !library.value) act({ type: 'search' })
    return
  }
  if (library.value) act({ type: 'closeSearch' })
  viewing.value = { zone, player }
}

// Clicking your library on the table is easy to do by accident, so it asks first;
// the Search library button does not.
async function viewFromSeat(zone: ViewedZone, player: string) {
  if (zone === 'library' && player === you.value && !library.value) {
    const confirmed = await askConfirm({
      title: 'Search your library?',
      message: 'You will see every card in your library, in order.',
      confirmLabel: 'Search library',
    })
    if (!confirmed) return
  }
  view(zone, player)
}

function closePile() {
  if (pile.value?.library) act({ type: 'closeSearch' })
  viewing.value = undefined
}

const pile = computed(() => {
  if (library.value) return { title: 'Your library', library: true, cards: library.value }
  const showing = viewing.value
  if (!showing) return undefined
  const owner = players.value.find(player => player.key === showing.player)
  return {
    title: `${owner?.key === you.value ? 'Your' : `${displayName(owner?.name)}'s`} ${PLAY_ZONES[showing.zone].toLowerCase()}`,
    library: false,
    // Cards enter a zone at the end of the list, so the newest is the top card.
    cards: cards.value.filter(card => card.zone === showing.zone && card.owner === showing.player).reverse(),
  }
})

// The card size in the pile panel (library, graveyard, exile), like the cardpool's slider.
// Kept for every game in this browser; a double-click on the slider puts it back.
const PILE_SCALE_KEY = 'lcl-pile-scale'
const PILE_SCALE_MIN = 0.6
const PILE_SCALE_MAX = 2.4
const PILE_CARD_W = 72
const pileScale = ref(1)
onMounted(() => {
  const saved = Number(localStorage.getItem(PILE_SCALE_KEY))
  if (saved >= PILE_SCALE_MIN && saved <= PILE_SCALE_MAX) pileScale.value = saved
})
watch(pileScale, (scale) => {
  try {
    if (scale === 1) localStorage.removeItem(PILE_SCALE_KEY)
    else localStorage.setItem(PILE_SCALE_KEY, String(scale))
  } catch {
    // Storage blocked: the size still holds until the page reloads.
  }
})

// The filter searches the whole card: name, type line and rules text. Every word has to be
// somewhere on it, so "draw card" finds "draw a card".
const pileCards = computed(() => {
  const words = libraryFilter.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return (pile.value?.cards ?? [])
    .map((card, index) => ({ card, position: index + 1 }))
    .filter(({ card }) => {
      if (!words.length) return true
      const haystack = [card.name, card.typeLine, card.text].filter(Boolean).join('\n').toLowerCase()
      return words.every(word => haystack.includes(word))
    })
})

// Alt-inspect shows the card beside the pointer, flipping sides near the window edges;
// so does hovering a card name in the log.
const pointer = reactive({ x: 0, y: 0 })
function trackPointer(event: MouseEvent) {
  pointer.x = event.clientX
  pointer.y = event.clientY
  if (event.type === 'mousemove') settling.value = false
}
// Hands shown to you count too, so Alt shows their cards.
const allVisibleCards = computed(() => [...cards.value, ...(library.value ?? []), ...revealed.value.flatMap(reveal => reveal.cards)])
const menuCard = computed(() => allVisibleCards.value.find(card => card.id === menu.value.id))
const hovered = computed(() => allVisibleCards.value.find(card => card.id === (hoveredId.value || menu.value.id)))
// The commander damage chip under the pointer: Alt shows that commander's card.
const chipCard = shallowRef<{ id: string, name: string, image?: string }>()
// The Paste button under the pointer: the copied card shows beside it.
const pasteHover = ref(false)
const preview = computed<TableCard | undefined>(() => {
  if (pasteHover.value && clipboard.value) {
    const { id, name } = clipboard.value
    const source = allVisibleCards.value.find(card => card.id === id)
    return { id: 'paste', owner: '', controller: '', zone: 'battlefield', tapped: false, faceDown: false, transformed: false, name, image: source?.image, backImage: source?.backImage }
  }
  if (logCard.value) {
    const { card: name, image, backImage } = logCard.value
    return { id: 'log', owner: '', controller: '', zone: 'graveyard', tapped: false, faceDown: false, transformed: false, name, image, backImage }
  }
  if (alt.value && chipCard.value) {
    const { id, name, image } = chipCard.value
    return { id, owner: '', controller: '', zone: 'command', tapped: false, faceDown: false, transformed: false, name, image }
  }
  return alt.value && hovered.value?.name ? shown(hovered.value) : undefined
})
const fallbackImage = ref('')
const fallbackText = ref('')
const previewImage = computed(() => (preview.value?.transformed ? preview.value.backImage : preview.value?.image) || fallbackImage.value)
const previewStyle = computed(() => {
  const width = Math.min(320, window.innerWidth * 0.4, window.innerHeight * 0.7 / 1.397)
  const height = width * 1.397
  const gap = 24
  const right = pointer.x + gap
  const left = right + width > window.innerWidth - 8 ? pointer.x - gap - width : right
  const top = Math.min(window.innerHeight - height - 8, Math.max(8, pointer.y - height / 2))
  return { left: `${Math.max(8, left)}px`, top: `${top}px`, width: `${width}px` }
})

watch(() => preview.value?.name, async (name, _, onCleanup) => {
  fallbackImage.value = ''
  fallbackText.value = ''
  if (!name || preview.value?.image) return
  let current = true
  onCleanup(() => { current = false })
  const found = await fetchCardByName(name).catch(() => null)
  if (current && found) {
    fallbackImage.value = getCardImageUrl(found, 'normal') ?? ''
    fallbackText.value = found.oracle_text ?? ''
  }
})

function openMenu(card: TableCard, event: MouseEvent) {
  // Ctrl, Cmd or Shift-click adds a battlefield card to the selection or takes it out.
  if ((event.ctrlKey || event.metaKey || event.shiftKey) && selectable(card) && canPlay.value) {
    toggleSelected(card)
    return
  }
  if (!card.name && !mine(card)) return
  // Your hand is busy picking a card at random.
  if (randomDiscard.value && card.zone === 'hand') return
  libraryMenu.value = undefined
  handMenu.value = undefined
  note.value = card.note ?? ''
  basePower.value = card.pt?.power ?? ''
  baseToughness.value = card.pt?.toughness ?? ''
  counterName.value = ''
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  menu.value = {
    id: card.id,
    x: Math.max(8, Math.min(event.clientX || bounds.right, window.innerWidth - 284)),
    y: Math.max(8, Math.min(event.clientY || bounds.top, window.innerHeight - 8)),
  }
}

// The card, library and hand menus open at the pointer and stay whole on screen however tall
// they grow (a section opened, a long name): measured when they open, move or change size, and
// moved up or left as far as needed. A resize is seen before the page is painted, so they
// never show cut off first.
const cardMenuEl = ref<HTMLElement>()
// Declared here, not with the library menu below: keepOnScreen reads it during setup.
const libraryMenu = ref<{ x: number, y: number }>()
const libraryMenuEl = ref<HTMLElement>()
const handMenuEl = ref<HTMLElement>()
function keepOnScreen(el: Ref<HTMLElement | undefined>, spot: () => { x: number, y: number } | undefined) {
  let observer: ResizeObserver | undefined
  const fit = () => {
    const box = el.value?.getBoundingClientRect()
    const at = spot()
    if (!box?.width || !at) return
    const x = Math.round(Math.max(8, Math.min(at.x, window.innerWidth - box.width - 8)))
    const y = Math.round(Math.max(8, Math.min(at.y, window.innerHeight - box.height - 8)))
    if (x !== at.x) at.x = x
    if (y !== at.y) at.y = y
  }
  watch(el, (now) => {
    observer?.disconnect()
    observer = now ? new ResizeObserver(fit) : undefined
    if (now) observer!.observe(now)
  })
  // Opened again somewhere else, at the same size.
  watch(() => {
    const at = spot()
    return at ? `${at.x},${at.y}` : ''
  }, () => nextTick(fit))
  onBeforeUnmount(() => observer?.disconnect())
}
keepOnScreen(cardMenuEl, () => menu.value.id ? menu.value : undefined)
keepOnScreen(libraryMenuEl, () => libraryMenu.value)
keepOnScreen(handMenuEl, () => handMenu.value)

function closeMenu() {
  menu.value.id = ''
  libraryMenu.value = undefined
  handMenu.value = undefined
  // The menu goes before the pointer can leave its Paste button.
  pasteHover.value = false
}

// ── Player menu: right-click another player's portrait or name ──────────────

const { openChat } = useChat()
const { presenceOf } = usePlayerPresence()
const playerMenu = reactive({ player: '', key: '', x: 0, y: 0 })
const playerMenuItems = computed<CardMenuItem[]>(() => [{
  key: 'chat', label: 'Chat', icon: '❝',
  hint: playerMenu.player && presenceOf(playerMenu.player) === 'offline' ? 'Offline: messages cannot arrive now' : undefined,
}, ...(self.value && !spectating.value
  ? Object.entries(AIMED_EMOTES)
    // Hurrying someone only makes sense while it is their move.
    .filter(([emote]) => emote !== 'hurry' || state.value?.turn === playerMenu.key)
    .map(([emote, { icon, label }]) => ({ key: `emote:${emote}`, label, icon, image: emoteArt(emote), disabled: !connected.value }))
  : [])])

function openPlayerMenu(player: TablePlayer, event: MouseEvent) {
  closeMenu()
  emoteTrayOpen.value = false
  Object.assign(playerMenu, { player: player.name, key: player.key, x: event.clientX, y: event.clientY })
}

function selectPlayerMenu(item: string) {
  if (item === 'chat') return openChat(playerMenu.player)
  const emote = item.startsWith('emote:') ? item.slice(6) : ''
  if (Object.hasOwn(AIMED_EMOTES, emote)) sendEmote({ emote: emote as keyof typeof AIMED_EMOTES, to: playerMenu.key })
}

// ── Table extras: emotes and the turn timer ─────────────────────────────────

// Reactions at your portrait, emotes aimed at another player, pings on the table and cheers
// from spectators. They pass through the table and are gone: nothing is saved or logged.
const emoteLayer = ref<{ receive: (event: TableEmote) => void, clear: () => void }>()
const emoteTrayOpen = ref(false)

// The HUD rests after a few seconds (Settings, 3 by default) without a move, a click, a key or
// the wheel: everything but your hand fades out; as long again later the hand goes too, unless
// you keep it (then it also stays where it is instead of sinking). The next input brings it all
// back. It stays while you drag a card, scry or surveil, have cards selected, or have a menu
// or the emotes open. Turned off in Settings, it never rests.
const hudIdle = ref(false)
const hudAsleep = ref(false)
let hudIdleTimer: ReturnType<typeof setTimeout> | undefined
let hudSleepTimer: ReturnType<typeof setTimeout> | undefined
function wakeHud() {
  hudIdle.value = false
  hudAsleep.value = false
  clearTimeout(hudIdleTimer)
  clearTimeout(hudSleepTimer)
  if (!hudFade.value) return
  const idleMs = hudFadeSeconds.value * 1000
  hudIdleTimer = setTimeout(() => { hudIdle.value = true }, idleMs)
  if (hudFadeHand.value) hudSleepTimer = setTimeout(() => { hudAsleep.value = true }, 2 * idleMs)
}
// A changed setting starts the count again from now.
watch([hudFade, hudFadeHand, hudFadeSeconds], wakeHud)
const hudResting = computed(() => hudFade.value && hudIdle.value && !dragging.value && !looking.value.length && !selectedCards.value.length
  && !handMenu.value && !emoteTrayOpen.value)
// How far the hand sinks while the HUD rests: from the foot of its column to the HUD's foot.
const hudSink = ref(0)
watch(hudResting, (resting) => {
  if (!resting || !hudEl.value) return
  const fan = hudEl.value.querySelector('.hand-fan')?.getBoundingClientRect()
  if (fan) hudSink.value = Math.max(0, Math.round(hudEl.value.getBoundingClientRect().bottom - fan.bottom))
})
const HUD_WAKERS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'dragover', 'touchstart'] as const
onMounted(() => {
  for (const type of HUD_WAKERS) window.addEventListener(type, wakeHud, { passive: true, capture: true })
  wakeHud()
})
onBeforeUnmount(() => {
  for (const type of HUD_WAKERS) window.removeEventListener(type, wakeHud, { capture: true })
  clearTimeout(hudIdleTimer)
  clearTimeout(hudSleepTimer)
})
// The server drops a flood anyway; this keeps a double click from sending twice.
const EMOTE_GAP_MS = 400
let emotedAt = 0
const canEmote = computed(() => connected.value && Boolean(state.value && (spectating.value || self.value)))

function sendEmote(request: EmoteRequest) {
  if (!canEmote.value || Date.now() - emotedAt < EMOTE_GAP_MS) return
  if (send({ type: 'emote', ...request })) emotedAt = Date.now()
}

function receiveEmote(event: TableEmote) {
  // A nudge on your turn calls "Your turn" again, as passing does, even with emotes hidden.
  if (event.emote === 'hurry' && event.to === you.value && event.by !== you.value && yourTurn.value && !spectating.value) {
    showTurnBanner()
    sound.turn(true)
  }
  // With the others' emotes hidden you still see your own, so you know they went out.
  if (!showEmotes.value && event.by !== you.value) return
  emoteLayer.value?.receive(event)
  if (event.emote === 'wait') sound.emote('wait')
  else if (event.emote === 'ping') sound.emote('ping')
  // A tomato is heard when it lands, not when it is thrown.
  else if (event.emote === 'tomato') setTimeout(() => sound.emote('splat'), 900)
  else sound.emote('pop')
}

// A middle click, or P with the pointer over the table, points everyone at that spot.
function ping(spot: CursorSpot | null) {
  if (spot && self.value && !spectating.value) sendEmote({ emote: 'ping', spot })
}
let middleClick: { x: number, y: number, pointer: number } | undefined

// The turn timer is a soft limit: your own turn running past it chimes once and makes Pass
// turn call for attention until the turn moves on; the others may nudge you.
const turnTimer = computed(() => state.value?.turnTimer)
const overtime = ref(false)
watch(() => `${state.value?.turnNumber}:${state.value?.turn}:${turnTimer.value?.minutes ?? 0}`, () => { overtime.value = false })
const canNudge = computed(() => connected.value && Boolean(self.value && !self.value.conceded && !yourTurn.value))

// How long the current turn has run, timer or not: counted here from the server's figure,
// moved only when the turn changes or the figure drifts by more than message latency.
const turnNow = ref(Date.now())
let turnStartedAt = 0
let turnClockId = ''
watch(() => [state.value?.turn, state.value?.turnNumber, state.value?.turnElapsedMs] as const, ([turn, number, elapsed]) => {
  if (elapsed === undefined) return
  const id = `${turn}:${number}`
  const base = Date.now() - elapsed
  if (id !== turnClockId || Math.abs(base - turnStartedAt) > 1500) {
    turnClockId = id
    turnStartedAt = base
  }
  turnNow.value = Date.now()
}, { immediate: true })
let turnTicker: ReturnType<typeof setInterval> | undefined
onMounted(() => { turnTicker = setInterval(() => { turnNow.value = Date.now() }, 1000) })
onBeforeUnmount(() => clearInterval(turnTicker))
const turnRunning = computed(() => {
  if (!turnStartedAt) return '—'
  const seconds = Math.floor(Math.max(0, turnNow.value - turnStartedAt) / 1000)
  const hours = Math.floor(seconds / 3600)
  const mmss = `${Math.floor(seconds / 60) % 60}:${String(seconds % 60).padStart(2, '0')}`
  return hours ? `${hours}:${mmss.padStart(5, '0')}` : mmss
})
function onTimeUp() {
  if (!yourTurn.value || spectating.value) return
  overtime.value = true
  sound.timeUp()
}
function nudge() {
  if (state.value) sendEmote({ emote: 'hurry', to: state.value.turn })
}

// ── Library menu: right-click your library ──────────────────────────────────

// Basic lands left in your library, as the server counts them.
const libraryBasics = computed(() => state.value?.basics ?? [])
// Drawing, scrying and searching wait until the cards owed to the bottom after a mulligan are put there.
const libraryBusy = computed(() => !canPlay.value || !self.value?.libraryCount || Boolean(state.value?.bottomRemaining))

function openLibraryMenu(event: MouseEvent) {
  if (!canPlay.value) return
  closeMenu()
  libraryMenu.value = {
    x: Math.max(8, Math.min(event.clientX, window.innerWidth - 328)),
    y: Math.max(8, Math.min(event.clientY, window.innerHeight - 8)),
  }
}

function libraryAction(run: () => void) {
  run()
  closeMenu()
}

function fetchBasic(name: string, zone: 'hand' | 'battlefield') {
  libraryAction(() => act({ type: 'fetchBasic', name, zone }))
}

// The Search library button asks first: take one of your basic lands (the library is shuffled
// after), or search the whole library freely, which shows it in order and leaves the shuffle to you.
const librarySearchOpen = ref(false)
watch(canPlay, (playing) => {
  if (!playing) librarySearchOpen.value = false
})

function openLibrarySearch() {
  if (library.value) closePile()
  else librarySearchOpen.value = true
}

function fetchBasicFromSearch(name: string, zone: 'hand' | 'battlefield') {
  librarySearchOpen.value = false
  act({ type: 'fetchBasic', name, zone })
}

function searchFreely() {
  librarySearchOpen.value = false
  view('library', you.value)
}

// A clicked hand card keeps the focus, and with it stays raised in the fan: it settles back
// two seconds later (while the pointer is still on it, hovering keeps it up as usual).
let handFocusTimer: ReturnType<typeof setTimeout> | undefined
function settleHandCard(event: MouseEvent) {
  const card = event.currentTarget as HTMLElement
  clearTimeout(handFocusTimer)
  handFocusTimer = setTimeout(() => {
    if (card.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
  }, 2000)
}
onBeforeUnmount(() => clearTimeout(handFocusTimer))

function hover(card: TableCard | null) {
  hoveredId.value = card?.id ?? ''
  // Find out which tokens the card makes, for its token buttons.
  if (card && canPlay.value && mine(card)) lookUp(card)
}

function moveFromMenu(zone: PlayZone, options: { bottom?: boolean, faceDown?: boolean } = {}) {
  const card = menuCard.value
  if (!card) return
  // A spell resolved from the stack by anyone lands on its caster's battlefield.
  const caster = card.zone === 'stack' && zone === 'battlefield' ? players.value.find(player => player.key === card.controller && !player.conceded)?.key : undefined
  act({ type: 'move', id: card.id, zone, ...options, ...(caster ? { controller: caster } : {}) })
  closeMenu()
}

function cardAction(type: 'tap' | 'flip' | 'transform') {
  if (!menuCard.value) return
  act({ type, id: menuCard.value.id })
  closeMenu()
}

// Base power and toughness, set from the card menu and shown over the card's own box.
const basePower = ref('')
const baseToughness = ref('')
const ptValid = computed(() => PT_VALUE.test(basePower.value.trim()) && PT_VALUE.test(baseToughness.value.trim()))
function setBasePt(clear = false) {
  if (!menuCard.value || (!clear && !ptValid.value)) return
  act({ type: 'pt', id: menuCard.value.id, power: clear ? '' : basePower.value.trim(), toughness: clear ? '' : baseToughness.value.trim() })
  closeMenu()
}

// A counter chip clicked on the card itself.
function bumpCounter(card: TableCard, name: string, delta: number) {
  if (canPlay.value && mine(card)) act({ type: 'counter', id: card.id, name, delta })
}
function counter(delta: number, name = counterName.value) {
  if (menuCard.value && name.trim()) act({ type: 'counter', id: menuCard.value.id, name, delta })
}
// Counters other than +1/+1 and −1/−1, each listed with its own − and +.
const otherCounters = computed(() => (menuCard.value?.counters ?? []).filter(entry => !(PT_COUNTERS as readonly string[]).includes(entry.name)))
function addCounter() {
  counter(1)
  counterName.value = ''
}

// A token the card makes: next to the card if it is on your battlefield.
function createTokenFrom(card: TableCard, token: CardToken) {
  const beside = card.zone === 'battlefield' && card.controller === you.value && card.x !== undefined
  const spot = beside ? { x: Math.min(85, card.x! + 4), y: Math.min(58, (card.y ?? 0) + 4) } : undefined
  const size = spot && fieldCardSize(you.value)
  act({
    type: 'token', name: token.name, note: '', scryfallId: token.id,
    ...(spot ? size ? clearOfBox(spot, size, lifeBoxOf(you.value)) : spot : {}),
  })
}

// Ctrl+C on a card, Ctrl+V for another copy on your battlefield (as a token), or on the
// stack with the pointer over it. A copied stack entry is always copied onto the stack.
const clipboard = ref<{ id: string, name: string }>()
function copyCard(card: TableCard) {
  if (!card.name) return
  clipboard.value = { id: card.id, name: card.name }
  notify(`copied ${card.name} · Ctrl+V puts a copy on your battlefield`)
}
function pasteCard(at?: { clientX: number, clientY: number }) {
  if (!clipboard.value) return
  const overStack = at && document.elementFromPoint(at.clientX, at.clientY)?.closest('.stack-rail')
  if (overStack || allVisibleCards.value.find(card => card.id === clipboard.value?.id)?.ability) {
    act({ type: 'clone', id: clipboard.value.id, zone: 'stack' })
    return
  }
  const point = at ? ownAreaPoint(at.clientX, at.clientY) : undefined
  const place = point
    ? clearOfBox({
        x: Math.min(100 - point.card.w, Math.max(0, point.x - point.card.w / 2)),
        y: Math.min(100 - point.card.h, Math.max(0, point.y - point.card.h / 2)),
      }, point.card, lifeBoxOf(you.value))
    : {}
  act({ type: 'clone', id: clipboard.value.id, ...place })
}

// H holds a card up in your highlight zone: large over the middle of your battlefield, for the
// whole table to see (the cards a spell exiles from your library to pick from, say). H on a card
// held up puts it back where it was taken from, as it lay there.
function highlightCard(card: TableCard) {
  if (!canPlay.value || !mine(card) || card.ability || state.value?.bottomRemaining) return
  if (randomDiscard.value && card.zone === 'hand') return
  if (menu.value.id === card.id) closeMenu()
  act({ type: 'highlight', id: card.id })
  hoveredId.value = ''
}
// The key: the hovered card; over a selection or nothing, the whole selection; over your library, its top card.
function highlightHovered(card?: TableCard) {
  if (!canPlay.value || state.value?.bottomRemaining) return
  if (selected.value.size && (!card || selected.value.has(card.id))) {
    closeMenu()
    moveSelected('highlight')
  } else if (card) {
    highlightCard(card)
  } else {
    const over = document.elementFromPoint(pointer.x, pointer.y)
    const onLibrary = over?.closest('.zone--library') && over.closest<HTMLElement>('[data-seat]')?.dataset.seat === you.value
    if (onLibrary && self.value?.libraryCount) act({ type: 'highlight', id: LIBRARY_TOP })
  }
}

// ── Attacking ───────────────────────────────────────────────────────────────

// Creatures declared as attacking, shared with the table: card id → the player they attack.
const attacks = computed(() => state.value?.attacks ?? {})
// Your creatures waiting for the click on the battlefield of the player they attack.
const aiming = ref<string[] | null>(null)
// A: on your creature (over a selection: every creature of yours in it), the next click on
// another player's battlefield sends them to attack that player. On a creature already
// attacking, it (or the selection's attackers) leaves combat. Shift+A: all of yours leave.
function attackKey(all: boolean, card?: TableCard) {
  if (!canPlay.value) return
  const attacking = (entry: TableCard) => Boolean(attacks.value[entry.id])
  if (all) {
    aiming.value = null
    if (cards.value.some(entry => entry.controller === you.value && attacking(entry))) act({ type: 'attackClear' })
    return
  }
  const group = selected.value.size && (!card || selected.value.has(card.id)) ? selectedCards.value : card ? [card] : []
  const creatures = group.filter(entry => entry.zone === 'battlefield' && entry.controller === you.value && !entry.ability)
  if (card && attacking(card) && creatures.some(entry => entry.id === card.id)) {
    aiming.value = null
    act({ type: 'attackClear', ids: creatures.filter(attacking).map(entry => entry.id) })
    return
  }
  aiming.value = creatures.length ? creatures.map(entry => entry.id) : null
}
function declareAttack(target: string) {
  if (aiming.value?.length) act({ type: 'attack', ids: aiming.value, target })
  aiming.value = null
}
// Combat ends with the turn; a table you cannot act at lets go of the aim.
watch(() => [state.value?.turn, canPlay.value], () => { aiming.value = null })

const typing = (target: EventTarget | null) => Boolean((target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]'))

function onKey(event: KeyboardEvent) {
  if (event.key === 'Alt' && !event.ctrlKey) {
    event.preventDefault()
    alt.value = true
  }
  if (event.key === 'Escape') {
    if (librarySearchOpen.value) {
      librarySearchOpen.value = false
      return
    }
    closeMenu()
    sidePanel.value = null
    emoteTrayOpen.value = false
    tokenOpen.value = false
    nodeMode.value = false
    nodeDraft.value = undefined
    nodeForm.value = undefined
    drawTool.value = null
    aiming.value = null
    clearSelection()
    return
  }
  // The table's shortcuts wait while the library search modal is open.
  if (librarySearchOpen.value) return
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !typing(event.target)) {
    const key = event.key.toLowerCase()
    if (key === 'a' && canPlay.value) {
      event.preventDefault()
      selectAll()
    } else if (key === 'c' && hovered.value?.name && !window.getSelection()?.toString()) {
      event.preventDefault()
      copyCard(hovered.value)
    } else if (key === 'v' && clipboard.value && canPlay.value) {
      event.preventDefault()
      pasteCard({ clientX: pointer.x, clientY: pointer.y })
    }
    return
  }
  // The arrow keys move the camera while held (their repeats included, so the page never scrolls).
  if (ARROW_PUSH[event.key] && !event.altKey && !typing(event.target)) {
    event.preventDefault()
    holdArrow(event.key, event.shiftKey)
    return
  }
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || typing(event.target)) return
  const key = event.key.toLowerCase()
  const card = hovered.value
  if (key === 'e' && canEmote.value) emoteTrayOpen.value = !emoteTrayOpen.value
  // P: pass the turn, only when the Pass turn button could be clicked.
  else if (key === 'p') {
    if (!spectating.value && canPlay.value && yourTurn.value && !endStep.value?.open) passTurn()
  }
  else if (key === 'd') act({ type: 'draw' })
  else if (key === 'u') act({ type: 'untap' })
  else if (key === '0') resetZoom()
  else if (key === 'c') anchorTable()
  else if (key === 'a') attackKey(event.shiftKey, card)
  else if (key === 's' && event.shiftKey) sortField()
  else if (key === 't' && selected.value.size && (!card || selected.value.has(card.id))) tapSelected()
  // G: into the graveyard, the hovered card or, over a selection or nothing, the whole selection.
  else if (key === 'g' && canPlay.value && selected.value.size && (!card || selected.value.has(card.id))) {
    closeMenu()
    moveSelected('graveyard')
  }
  // J: into exile, the same way.
  else if (key === 'j' && canPlay.value && selected.value.size && (!card || selected.value.has(card.id))) {
    closeMenu()
    moveSelected('exile')
  }
  else if ((key === 'delete' || key === 'backspace') && selected.value.size && (!card || selected.value.has(card.id))) {
    for (const token of selectedCards.value.filter(entry => entry.token)) act({ type: 'delete', id: token.id })
  }
  // F or Shift+F on a double-faced card in your hand shows its back, to you alone.
  else if (key === 'f' && card?.zone === 'hand' && card.backImage) toggleBack(card)
  else if (key === 'h') highlightHovered(card)
  else if (card && editable(card)) {
    if (key === 't' && card.zone === 'battlefield') act({ type: 'tap', id: card.id })
    if ((key === 'delete' || key === 'backspace') && card.token) {
      act({ type: 'delete', id: card.id })
      hoveredId.value = ''
    }
    if (key === 'f' && (['battlefield', 'stack', 'exile'].includes(card.zone) || (card.zone === 'highlight' && !event.shiftKey))) {
      act({ type: event.shiftKey ? 'transform' : 'flip', id: card.id })
    }
    if (key === 'g' && canPlay.value && card.zone !== 'graveyard') {
      if (menu.value.id === card.id) closeMenu()
      act({ type: 'move', id: card.id, zone: 'graveyard' })
      hoveredId.value = ''
    }
    if (key === 'j' && canPlay.value && card.zone !== 'exile') {
      if (menu.value.id === card.id) closeMenu()
      act({ type: 'move', id: card.id, zone: 'exile' })
      hoveredId.value = ''
    }
  }
}

function releaseKey(event: KeyboardEvent) {
  if (event.key === 'Alt') alt.value = false
  if (ARROW_PUSH[event.key]) releaseArrow(event.key)
  // Letting go of Shift while an arrow is held slows the camera again.
  arrowFast = event.shiftKey
}

function blur() {
  alt.value = false
  stopPan()
  releaseArrow()
}

// The token form opens right beside the button that asked for it, at the board's left edge:
// about level with it (the form is some 215px tall and grows upwards from its foot).
const tokenPosition = ref({ left: 0, bottom: 0 })
const tokenForm = ref<HTMLFormElement>()
async function toggleToken(event: MouseEvent) {
  if (tokenOpen.value) {
    tokenOpen.value = false
    return
  }
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const width = Math.min(300, window.innerWidth - 20)
  tokenPosition.value = {
    left: Math.max(10, Math.min(bounds.right + 10, window.innerWidth - width - 10)),
    bottom: Math.max(10, window.innerHeight - (bounds.top + bounds.height / 2) - 108),
  }
  tokenOpen.value = true
  await nextTick()
  tokenForm.value?.querySelector('input')?.focus()
}

function createToken() {
  if (!tokenName.value.trim()) return
  act({ type: 'token', name: tokenName.value, note: tokenNote.value })
  tokenOpen.value = false
  tokenName.value = ''
  tokenNote.value = ''
}

// ── Draws fly from the library to the hand ──────────────────────────────────

// owner: whose library the cards leave, so they fly in that player's sleeve.
function flyCards(from: Element, to: Element, count: number, scale: number, owner: string) {
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  if (!a.width || !b.width) return
  const dx = b.left + b.width / 2 - (a.left + a.width / 2)
  const dy = b.top + b.height / 2 - (a.top + a.height / 2)
  const sleeve = sleeveOf(owner)
  for (let index = 0; index < Math.min(count, 7); index++) {
    // Created outside Vue, so styled inline. A sleeve is its art inside a square black or white border.
    const card = document.createElement(sleeve ? 'span' : 'img')
    if (sleeve) {
      const art = document.createElement('img')
      art.src = sleeve.image
      art.alt = ''
      art.referrerPolicy = 'no-referrer'
      Object.assign(art.style, { display: 'block', width: '100%', height: '100%', objectFit: 'cover' })
      card.append(art)
    } else {
      Object.assign(card, { src: CARD_BACK_IMAGE, alt: '' })
    }
    Object.assign(card.style, {
      position: 'fixed', left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`,
      zIndex: '60', borderRadius: sleeve ? '0' : '5%', pointerEvents: 'none', boxShadow: '0 10px 24px rgba(0,0,0,0.85)',
      ...(sleeve ? { display: 'block', boxSizing: 'border-box', padding: `${a.width * 0.045}px`, background: sleeve.border === 'white' ? '#f3f1ec' : '#050505' } : {}),
    })
    document.body.append(card)
    card.animate([
      { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 30}px) rotate(-10deg) scale(${(1 + scale) / 2})`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(${scale})`, opacity: 0.15 },
    ], { duration: 560, delay: index * 90, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: 'both' })
      .finished.catch(() => undefined).finally(() => card.remove())
  }
}

// A basic land searched into a hand: it slips out beside its owner's library, face up and big
// enough to read, rests there a moment, then goes up into the hand. Everyone sees which land it was.
const FETCH_FLIGHT_MS = 1900
function flyFetched(fetched: FetchedBasic, image: string, yours: boolean) {
  const seat = `.seat[data-seat="${CSS.escape(fetched.by)}"]`
  // The deck is gone once its last card is taken: then from the empty library pile.
  const from = viewport.value?.querySelector(`[data-library="${CSS.escape(fetched.by)}"]`)
    ?? viewport.value?.querySelector(`${seat} [data-zone="library"] .zone__cards`)
  const to = yours ? document.querySelector('.hand-fan__cards') : viewport.value?.querySelector(`[data-hand="${CSS.escape(fetched.by)}"]`)
  if (!from || !to) return
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  if (!a.width || !a.height || !b.width) return
  // At rest it is at least about 160px tall, beside the deck on whichever side has room, and on screen.
  const grow = Math.max(1, Math.min(3, 160 / a.height))
  const half = { w: (a.width * grow) / 2, h: (a.height * grow) / 2 }
  const cx = a.left + a.width / 2
  const cy = a.top + a.height / 2
  const reach = a.width / 2 + half.w + 12
  const restX = cx + reach + half.w <= window.innerWidth - 8 ? reach : -reach
  const restY = Math.min(Math.max(0, 8 + half.h - cy), window.innerHeight - 8 - half.h - cy)
  const dx = b.left + b.width / 2 - cx
  const dy = b.top + b.height / 2 - cy
  const tilt = restX > 0 ? 4 : -4
  const img = document.createElement('img')
  Object.assign(img, { src: image, alt: '' })
  Object.assign(img.style, {
    position: 'fixed', left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`,
    zIndex: '60', borderRadius: '5%', pointerEvents: 'none',
    boxShadow: '0 14px 30px rgba(0,0,0,0.85), 0 0 0 1px rgba(227,173,92,0.6), 0 0 22px rgba(227,173,92,0.35)',
  })
  document.body.append(img)
  img.animate([
    { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
    { transform: `translate(${restX}px, ${restY}px) rotate(${tilt}deg) scale(${grow})`, opacity: 1, offset: 0.22 },
    { transform: `translate(${restX}px, ${restY}px) rotate(${tilt}deg) scale(${grow})`, opacity: 1, offset: 0.64, easing: 'cubic-bezier(0.5, 0, 0.3, 1)' },
    { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(${yours ? 1.3 : 0.4})`, opacity: 0.15 },
  ], { duration: FETCH_FLIGHT_MS, fill: 'both' })
    .finished.catch(() => undefined).finally(() => img.remove())
}

watch(state, async (next, previous) => {
  if (!next || !previous || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  // A basic just searched into a hand shows face up on its way, instead of as a card back.
  const fetched = next.fetched?.image && next.fetched.id !== previous.fetched?.id ? next.fetched : undefined
  const known = new Set([...previous.cards, ...(previous.library ?? [])].map(card => card.id))
  const drawn = next.you
    ? next.cards.filter(card => card.zone === 'hand' && card.owner === next.you && !known.has(card.id) && card.id !== fetched?.card).length
    : 0
  const others = next.players.flatMap((player) => {
    const before = previous.players.find(entry => entry.key === player.key)
    if (!before || player.key === next.you) return []
    const count = Math.min(player.handCount - before.handCount, before.libraryCount - player.libraryCount) - (fetched?.by === player.key ? 1 : 0)
    return count > 0 ? [{ key: player.key, count }] : []
  })
  if (!drawn && !others.length && !fetched) return
  await nextTick()
  if (fetched?.image) flyFetched(fetched, fetched.image, fetched.by === next.you)
  const libraryOf = (key: string) => viewport.value?.querySelector(`[data-library="${CSS.escape(key)}"]`)
  const ownLibrary = libraryOf(next.you)
  const fanEl = document.querySelector('.hand-fan__cards')
  if (drawn && ownLibrary && fanEl) flyCards(ownLibrary, fanEl, drawn, 1.3, next.you)
  for (const { key, count } of others) {
    const from = libraryOf(key)
    const to = viewport.value?.querySelector(`[data-hand="${CSS.escape(key)}"]`)
    if (from && to) flyCards(from, to, count, 0.4, key)
  }
})

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', releaseKey)
  window.addEventListener('blur', blur)
  window.addEventListener('mousemove', trackPointer, { passive: true })
  window.addEventListener('dragover', trackPointer, { passive: true })
})
onBeforeUnmount(() => {
  releaseArrow()
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', releaseKey)
  window.removeEventListener('blur', blur)
  window.removeEventListener('mousemove', trackPointer)
  window.removeEventListener('dragover', trackPointer)
  viewObserver?.disconnect()
  clearTimeout(landingTimer)
})
</script>

<template>
  <main
    class="commander-table" :class="{ 'commander-table--settling': settling }"
    @click="closeMenu(); sidePanel = null; emoteTrayOpen = false" @dragend="endDrag(); cursorShare.now()"
  >
    <header class="table-bar">
      <NuxtLink to="/play" class="table-bar__back">‹ LCL</NuxtLink>
      <h1>Commander Table</h1>

      <span v-if="spectating" class="table-bar__spectating">Spectating</span>
      <span v-if="state?.spectators" class="table-bar__eyebrow" data-emote-spectators>{{ state.spectators }} watching</span>

      <p v-if="!connected && !gameOver && !deletedGame" class="table-status" role="status">Connecting to the table…</p>
      <p v-else-if="message && !finishOpen" class="table-status" role="status">{{ message }}</p>
      <span v-else-if="savedTime" class="table-bar__eyebrow">Saved {{ savedTime }}</span>

      <!-- Every player's portrait, in turn order: click for one life less, right-click for one
           more (Shift: 5); pointing at one drops down their commander damage. Ping all
           does the same to everyone at once, Ping opponents to everyone but you. The portraits
           stay in the middle of the bar; the ping buttons sit to their left. -->
      <div v-if="state" class="bar-players" role="group" aria-label="Players' life" @click.stop>
        <!-- Left of the portraits, which keep the middle of the bar to themselves. -->
        <div class="bar-players__pings">
          <button
            type="button" class="bar-players__ping" :class="{ 'bar-players__ping--locked': pingLocked }" :disabled="!canPing"
            :title="pingLocked ? 'Ping all is locked while a player has locked their life total' : 'Ping all: every player loses 1 life · right-click: every player gains 1 · Shift: 5'"
            @click="pingAll(-1, $event)" @contextmenu.prevent="pingAll(1, $event)"
          >
            <span v-if="pingLocked" aria-hidden="true">🔒</span>
            <!-- A skull: it hits everyone, you too. -->
            <svg v-else class="bar-players__skull" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 1C4.4 1 2 3.5 2 6.8c0 1.9 0.8 3.2 2 4.1V13.4c0 0.6 0.4 1 1 1h6c0.6 0 1-0.4 1-1v-2.5c1.2-0.9 2-2.2 2-4.1C14 3.5 11.6 1 8 1Z" fill="#ece5d3" stroke="#5a4f3c" stroke-width="0.7" />
              <ellipse cx="5.6" cy="7.2" rx="1.7" ry="1.9" fill="#1a0705" />
              <ellipse cx="10.4" cy="7.2" rx="1.7" ry="1.9" fill="#1a0705" />
              <path d="M8 9.3l-1 1.7h2Z" fill="#1a0705" />
              <path d="M6.5 12.3v2.1M8 12.3v2.1M9.5 12.3v2.1" stroke="#5a4f3c" stroke-width="0.7" />
            </svg>&nbsp;Ping all
          </button>
          <button
            v-if="self" type="button" class="bar-players__ping" :class="{ 'bar-players__ping--locked': opponentsLocked }" :disabled="!canPingOpponents"
            :title="opponentsLocked ? 'Ping opponents is locked while an opponent has locked their life total' : 'Ping opponents: every opponent loses 1 life, you do not · right-click: every opponent gains 1 · Shift: 5'"
            @click="pingOpponents(-1, $event)" @contextmenu.prevent="pingOpponents(1, $event)"
          >
            <span v-if="opponentsLocked" aria-hidden="true">🔒</span>
            <!-- A drop of blood. -->
            <svg v-else class="bar-players__drop" viewBox="0 0 12 16" aria-hidden="true">
              <path d="M6 0.8C6 0.8 1.2 7 1.2 10.2a4.8 4.8 0 0 0 9.6 0C10.8 7 6 0.8 6 0.8Z" fill="#b3120d" stroke="#ff6b57" stroke-width="0.7" />
              <path d="M3.6 10.4c0 1.3 0.9 2.3 2 2.5" fill="none" stroke="#ffb3a6" stroke-width="0.9" stroke-linecap="round" opacity="0.8" />
            </svg>&nbsp;Ping opponents
          </button>
        </div>
        <div class="bar-players__icons">
        <div
          v-for="player in players" :key="player.key" class="bar-player"
          :class="{ 'bar-player--current': state.turn === player.key, 'bar-player--out': player.conceded }"
        >
          <button
            type="button" class="bar-player__icon" :disabled="!canTouchLife(player)"
            :aria-label="`${displayName(player.name)}: ${player.life} life. Click to take one, right-click to give one (Shift: 5).`"
            @click="changeLife(player, $event.shiftKey ? -5 : -1)" @contextmenu.prevent="canTouchLife(player) && changeLife(player, $event.shiftKey ? 5 : 1)"
          >
            <PlayersPlayerPortrait
              :name="player.name" :size="34" alt="" :tone="state.turn === player.key ? 'gold' : 'default'"
              :muted="player.conceded || player.online === false"
            />
            <span class="bar-player__life">{{ player.life }}</span>
          </button>
          <div v-if="commanders.length" class="bar-player__drop">
            <GamesPlayLifeTile
              row :player="player" :threats="commanders" :current="state.turn === player.key" :can-play="canPlay" :you="you"
              @life="changeLife(player, $event)" @damage="(commander, delta) => changeDamage(player, commander, delta)"
              @lock="act({ type: 'lockLife', locked: $event })" @inspect="chipCard = $event ?? undefined"
            />
          </div>
        </div>
        </div>
      </div>

      <div v-if="state" class="table-bar__tools">
        <!-- Spectators cheer from the stands; seated players have their button by their portrait. -->
        <div v-if="spectating" class="emote-spot emote-spot--bar" @click.stop>
          <button type="button" :aria-expanded="emoteTrayOpen" :disabled="!canEmote" title="Cheer (E)" @click="emoteTrayOpen = !emoteTrayOpen">
            <span aria-hidden="true">☺</span>&nbsp;Cheer
          </button>
          <GamesPlayEmoteTray
            v-if="emoteTrayOpen" class="emote-spot__tray" :players="players" :you="you" spectator :disabled="!canEmote"
            @send="sendEmote" @close="emoteTrayOpen = false"
          />
        </div>
        <button
          type="button" class="stack-toggle" data-cursor-stack :class="{ 'stack-toggle--open': state.stackOpen, 'stack-toggle--busy': stack.length }"
          :aria-pressed="Boolean(state.stackOpen)" :disabled="!canPlay || stackLocked"
          :title="stackLocked ? 'The stack stays open while cards are on it' : `${state.stackOpen ? 'Close' : 'Open'} the stack for everyone · drop a card here to put it on the stack`"
          @click.stop="toggleStack" @dragover.prevent @drop.prevent.stop="drop($event, 'stack')"
        >Stack <span>{{ stack.length }}</span></button>
        <!-- Locked, the game log gets a padlock here that unlocks it and brings it back into view. -->
        <div class="log-toggle" :class="{ 'log-toggle--locked': mainLog.lock }">
          <button
            type="button" class="stack-toggle" :class="{ 'stack-toggle--open': logOpen }" :aria-pressed="logOpen"
            title="Show the game log: turns, life, draws, scry results and more" @click.stop="logOpen = !logOpen"
          >Log <span>{{ fullLog.length }}</span></button>
          <button
            v-if="mainLog.lock" type="button" class="log-toggle__lock" aria-label="Unlock the game log"
            :title="mainLog.lock.on === 'table' ? 'Locked onto the table. Click to unlock it and bring it back into view.' : 'Locked on the screen. Click to unlock it.'"
            @click.stop="unlockMainLog"
          >
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6">
              <rect x="3" y="7" width="10" height="7" rx="1" />
              <path d="M5 7V5a3 3 0 0 1 6 0v2" />
            </svg>
          </button>
        </div>
        <button
          type="button" class="side-toggle" data-side-toggle :class="{ 'side-toggle--on': sidePanel }"
          :aria-expanded="Boolean(sidePanel)" aria-controls="table-side" title="Settings, and the mouse and keyboard controls"
          @click.stop="sidePanel = sidePanel ? null : 'settings'"
        ><span aria-hidden="true">⚙</span>&nbsp;Settings</button>
        <button
          v-if="!spectating || isAdmin" type="button" :disabled="!connected || savingTurn || Boolean(finishVote || restartVote)"
          :title="finishVote ? 'A result is waiting for confirmation' : restartVote ? 'A restart vote is open' : 'Enter the final places; everyone at the table confirms them'"
          @click.stop="openFinishForm"
        >Finish game</button>
        <template v-if="!spectating">
          <button v-if="self?.conceded" type="button" class="tbtn--primary" :disabled="!connected" title="Come back into the game" @click="rejoin">Rejoin game</button>
          <button v-else type="button" class="tbtn--danger" :disabled="!canPlay" @click="concede">Concede</button>
        </template>
        <!-- Voice sits last, at the bar's right edge, where it is easy to find. -->
        <GamesDiscordVoice v-if="connected" :table="String(route.params.id)" :seated="!spectating" />
      </div>
    </header>

    <!-- Settings and controls: a drawer from the right, over the battlefields. A press anywhere
         else closes it; on the board the scrim takes that press, so no card acts on it. -->
    <div v-if="sidePanel" class="side-scrim" aria-hidden="true" @pointerdown.stop @click.stop="sidePanel = null" @contextmenu.prevent.stop="sidePanel = null" />
    <Transition name="side">
      <aside v-if="sidePanel && state" id="table-side" class="table-side" data-side-panel :aria-label="sidePanel === 'settings' ? 'Settings' : 'Controls'" @click.stop>
        <header class="table-side__head">
          <div class="table-side__tabs" role="tablist" aria-label="Sidebar">
            <button
              type="button" role="tab" :aria-selected="sidePanel === 'settings'" :class="{ 'table-side__tab--on': sidePanel === 'settings' }"
              @click="sidePanel = 'settings'"
            ><span aria-hidden="true">⚙</span>&nbsp;Settings</button>
            <button
              type="button" role="tab" :aria-selected="sidePanel === 'controls'" :class="{ 'table-side__tab--on': sidePanel === 'controls' }"
              @click="sidePanel = 'controls'"
            ><span aria-hidden="true">⌨</span>&nbsp;Controls</button>
          </div>
          <button type="button" class="table-close" aria-label="Close" @click="sidePanel = null">×</button>
        </header>
        <div class="table-side__body">
          <GamesPlayTableSettings
            v-if="sidePanel === 'settings'" stacked
            v-model:felt="felt" v-model:showMats="showMats" v-model:turnOpponents="turnOpponents" v-model:snapGrid="snapGrid" v-model:stackStyle="stackStyle" v-model:sounds="sounds" v-model:soundVolume="soundVolume" v-model:music="music" v-model:musicVolume="musicVolume"
            v-model:emotes="showEmotes" v-model:hudFade="hudFade" v-model:hudFadeHand="hudFadeHand" v-model:hudFadeSeconds="hudFadeSeconds" :turn-timer="turnTimer?.minutes ?? 0"
            :can-play="canPlay" :seated="!spectating" :turn-number="state.turnNumber"
            :playmat="self?.playmat ?? ''" :tap-left="Boolean(self?.tapLeft)" :auto-lands="!self?.manualLands"
            :sleeve="self?.sleeve" :commander="(self?.commanders ?? []).map(commander => commander.name).join(' / ')"
            @act="act" @playmat="savePlaymat" @tap="saveTapLeft" @lands="saveAutoLands" @sleeve="saveSleeve"
          />
          <div v-else class="table-controls">
            <p class="table-controls__legend">
              <kbd>Key</kbd> keyboard <kbd class="table-controls__mouse">Click</kbd> mouse
            </p>
            <section v-for="group in CONTROL_GROUPS" :key="group.title" class="table-controls__group">
              <h3>{{ group.title }}</h3>
              <dl>
                <div v-for="row in group.rows" :key="row.text" class="table-controls__row">
                  <dt>
                    <template v-for="(combo, index) in row.keys" :key="combo">
                      <span v-if="index" class="table-controls__or">or</span>
                      <span class="table-controls__combo">
                        <template v-for="(part, step) in comboParts(combo)" :key="part">
                          <span v-if="step" class="table-controls__plus">+</span>
                          <kbd :class="{ 'table-controls__mouse': MOUSE_INPUT.test(part) }">{{ part }}</kbd>
                        </template>
                      </span>
                    </template>
                  </dt>
                  <dd>{{ row.text }}</dd>
                </div>
              </dl>
            </section>
          </div>
        </div>
      </aside>
    </Transition>

    <div v-if="gameOver" class="table-loading">
      <section class="table-recorded" role="status">
        <p class="table-recorded__eyebrow">Game over</p>
        <template v-if="finishedGame">
          <h2>Game recorded</h2>
          <p class="table-recorded__id">Saved as <strong>{{ finishedGame }}</strong></p>
        </template>
        <template v-else>
          <h2>Game finished</h2>
          <p class="table-recorded__id">Games with two players are not recorded in the game history.</p>
        </template>
        <div class="table-recorded__actions">
          <NuxtLink v-if="finishedGame" :to="`/gameList?highlight=${encodeURIComponent(finishedGame)}`" class="table-recorded__primary">
            Go to game history
          </NuxtLink>
          <NuxtLink v-else to="/play" class="table-recorded__primary">Back to Play</NuxtLink>
          <button v-if="canCloseWindow" type="button" class="table-recorded__secondary" @click="closeWindow">
            Close window
          </button>
        </div>
      </section>
    </div>
    <div v-else-if="deletedGame" class="table-loading">
      <p>An admin ended this game without recording a result. <NuxtLink to="/play">Back to Play</NuxtLink></p>
    </div>
    <div v-else-if="!state" class="table-loading">
      <p>Waiting for the table. Saved games can also be reopened from Play.</p>
    </div>
    <template v-else>
      <div class="table-board">
        <!-- Whose turn it is, its clocks and Pass turn, at the board's right edge, halfway down.
             Pass turn only on your turn. -->
        <aside v-if="state" ref="turnDockEl" class="turn-dock" aria-label="Turn" @click.stop>
          <div class="turn-dock__panel">
            <p class="turn-dock__who">
              <span class="turn-dock__eyebrow">Turn {{ state.turnNumber }}</span>
              <strong>{{ displayName(turnPlayer?.name) || '—' }}</strong>
              <span v-if="yourTurn" class="turn-dock__yours">Your turn</span>
            </p>
            <!-- Only on your turn: otherwise it folds away and the rest closes up. -->
            <div v-if="!spectating" class="turn-dock__pass" :class="{ 'turn-dock__pass--shown': yourTurn }" :inert="!yourTurn">
              <div>
                <button
                  type="button" class="pass-turn" :class="{ 'pass-turn--active': yourTurn && canPlay, 'pass-turn--overtime': overtime && yourTurn && canPlay }"
                  :disabled="!canPlay || !yourTurn || endStep?.open" @click.stop="passTurn()"
                >
                  <span class="pass-turn__label">{{ passLabel }}</span>
                  <small>Next: {{ displayName(nextPlayer?.name) || '—' }}</small>
                </button>
              </div>
            </div>
          </div>
          <!-- With a turn timer the limit stands behind the running time ("1:40 / 2:00"). -->
          <div class="turn-dock__running" :role="turnTimer ? undefined : 'timer'" title="How long this turn has run">
            <span class="turn-dock__eyebrow">This turn</span>
            <GamesPlayTurnClock
              v-if="turnTimer" :minutes="turnTimer.minutes" :elapsed-ms="turnTimer.elapsedMs" :turn-key="state.turn" :turn-number="state.turnNumber"
              :yours="yourTurn && !spectating" :can-nudge="canNudge" :player-name="turnPlayer?.name ?? ''"
              @nudge="nudge" @time-up="onTimeUp"
            />
            <strong v-else>{{ turnRunning }}</strong>
          </div>
        </aside>
        <!-- The camera, floating at the board's top left under the menu. Rests with the HUD. -->
        <div ref="zoomToolsEl" class="zoom-tools" :class="{ 'zoom-tools--idle': hudResting }" role="group" aria-label="Zoom" @click.stop @pointerdown.stop>
          <button type="button" aria-label="Zoom in" title="Zoom in (wheel or pinch)" :disabled="camera.zoom >= zoomRange.max - 0.001" @click="zoomStep(1.25)">+</button>
          <button
            type="button" class="zoom-tools__fit" :class="{ 'zoom-tools__fit--off': !fitted }" :aria-pressed="fitted"
            :title="fitted ? 'The whole table fits the screen' : 'Fit the whole table on screen (0)'" @click="fitTable"
          >{{ zoomPercent }}%</button>
          <button type="button" aria-label="Zoom out" title="Zoom out (wheel or pinch)" :disabled="camera.zoom <= zoomRange.min + 0.001" @click="zoomStep(1 / 1.25)">−</button>
          <button
            type="button" class="zoom-tools__anchor" :class="{ 'zoom-tools__anchor--on': anchored }" :aria-pressed="anchored"
            aria-label="Centre the table" title="Centre the table, every portrait just on screen (C)" @click="anchorTable"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="5" r="2.4" /><path d="M12 7.4V21M7 11h10M4.5 14.5C5 18.5 8.2 21 12 21s7-2.5 7.5-6.5" />
            </svg>
          </button>
        </div>
        <p v-if="aiming?.length" class="attack-hint" role="status">
          Click the battlefield of the player {{ aiming.length === 1 ? 'it attacks' : `these ${aiming.length} attack` }}<kbd>Esc</kbd>
        </p>
        <!-- Table tools, halfway down the board's left edge: a token, a labelled area, the pencil.
             Part of the HUD: they rest with it. -->
        <GamesPlayTableTools
          v-if="!spectating" v-model:tool="drawTool" v-model:color="drawColor" v-model:width="drawWidth"
          :can-play="canPlay" :token-open="tokenOpen" :area-mode="nodeMode" :can-clear="pencil.wipeable.value.length > 0" :idle="hudResting"
          @token="toggleToken" @area="toggleNodeMode" @clear="pencil.clear()"
        />
        <div
          ref="viewport" class="board-viewport"
          :class="{ 'board-viewport--panning': panning, 'board-viewport--drawing': nodeMode, 'board-viewport--pen': drawTool === 'pen', 'board-viewport--eraser': drawTool === 'eraser', 'board-viewport--aiming': Boolean(aiming?.length) }"
          @wheel="zoom" @pointerdown="startPan" @pointermove="movePan" @pointerup="stopPan"
          @pointercancel="stopPan" @lostpointercapture="stopPan" @contextmenu.prevent
        >
          <div class="table-world" :style="worldStyle">
          <div class="seat-grid" :style="tableStyle">
            <!-- Upper row first, then the lower one with your own seat. Seats across the table are
                 mirrored so their front row faces yours. Each life total lies in its own seat's
                 corner nearest the middle of the table; with two players, at the left border. -->
            <template v-for="(row, rowIndex) in [upper, lower]" :key="rowIndex">
              <div v-if="row.length" class="seat-row">
                <GamesPlaySeat
                  v-for="(player, index) in row" :key="player.key" :top="rowIndex === 0" :mirrored="rowIndex === 0" :turned="turnOpponents && rowIndex === 0" :hand-in-dock="player.key === you"
                  :zones="zoneSide(row, index)" :player="player" :you="you" :cards="cards"
                  :current="state.turn === player.key" :can-play="canPlay" :felt="felt" :playmat="playmatOf(player)" :selected="selected" :attacks="attacks"
                  :land-bottom="landBottom(player.key)" :areas="areasOf(player.key)" :editing-area="nodeForm?.id" :lines="linesBySeat.get(player.key)" :dragging-id="dragging?.id" :lifted="liftedCards" :still="stillCards" :tokens-of="tokensOf"
                  :triggers="player.key === you ? triggerReminder : undefined" :spread="row.length === 1 ? tableLayout.spread : 0" :color="playerColor(players, player.key)"
                  @menu="openMenu" @hover="hover" @drag="startDrag" @drop="drop" @view="viewFromSeat" @drag-top="startTopDrag" @library-menu="openLibraryMenu" @select-pile="selectPile" @select-stack="selectStack" @player-menu="openPlayerMenu"
                  @token="createTokenFrom" @counter="bumpCounter" @transform="act({ type: 'transform', id: $event.id })" @area-edit="editArea" @area-delete="act({ type: 'areaDelete', id: $event })"
                  @area-move="(id, x, y, w, h) => act({ type: 'areaMove', id, x, y, ...(w !== undefined && h !== undefined ? { w, h } : {}) })" @mana="(card, unit) => act({ type: 'mana', id: card.id, unit })"
                  @add-mana="act({ type: 'addMana', mana: $event })" @extra-mana="(id, remove) => act({ type: 'extraMana', id, ...(remove ? { remove } : {}) })"
                >
                  <template #life>
                    <GamesPlayLifeTile
                      row :player="player" :threats="threats(player)" :current="state.turn === player.key" :can-play="canPlay" :you="you"
                      @life="changeLife(player, $event)" @damage="(commander, delta) => changeDamage(player, commander, delta)"
                      @lock="act({ type: 'lockLife', locked: $event })" @inspect="chipCard = $event ?? undefined"
                    />
                  </template>
                </GamesPlaySeat>
              </div>
            </template>
            <!-- The middle of the table, once a card of yours you are dragging comes near it: let go
                 here, it is held up in your highlight zone, large over your battlefield for everyone to see. -->
            <div
              v-if="!spectating" ref="highlightDrop" class="highlight-drop" :style="{ '--zone-scale': highlightScale }"
              :class="{ 'highlight-drop--open': highlightNear && dragging && canPlay && mine(dragging) && !dragging.ability, 'highlight-drop--over': highlightOver }"
              aria-label="Highlight zone"
              @dragenter="highlightOver = true" @dragover.prevent="highlightOver = true" @dragleave="highlightOver = false"
              @drop.prevent.stop="drop($event, 'highlight')"
            >
              <strong>Highlight</strong>
              <small>Drop to show it to the table</small>
            </div>
          </div>
          <!-- Attacking creatures: arrows into the battlefields of the players they attack. -->
          <GamesPlayAttackLayer
            :attacks="attacks" :aiming="aiming" :cards="cards" :areas="state.areas ?? []" :players="players" :you="you"
            @attack="declareAttack" @cancel="aiming = null"
          />
          <!-- A log locked onto the table lies here, in table pixels, and zooms and pans with it. -->
          <div class="board-log-layer" />
          </div>

        </div>

        <!-- Closed by default to leave the board its space; opening or closing it does so for everyone at the table. -->
        <section v-if="state.stackOpen" v-draggable-panel="'stack'" class="stack-rail" aria-label="Stack" @click.stop @dragover.prevent @drop.prevent.stop="drop($event, 'stack')">
          <header>
            <h2>Stack <span>{{ stack.length }}</span></h2>
            <button
              type="button" class="table-close" aria-label="Close the stack for everyone" :disabled="!canPlay || stackLocked"
              :title="stackLocked ? 'The stack stays open while cards are on it' : 'Close for everyone'" @click="toggleStack"
            >×</button>
          </header>
          <div class="stack-rail__cards">
            <GamesPlayCard
              v-for="card in stack" :key="card.id" :card="card" :movable="canPlay" :data-card-id="card.id"
              :class="{ 'table-card--dragging': liftedCards.has(card.id) }"
              :tokens="canPlay && mine(card) ? tokensOf(card) : undefined" :transformable="canPlay && editable(card)"
              @click.stop="openMenu(card, $event)" @contextmenu.prevent.stop="openMenu(card, $event)"
              @mouseenter="hover(card)" @mouseleave="hover(null)" @dragstart="startDrag(card, $event)" @token="createTokenFrom(card, $event)"
              @transform="act({ type: 'transform', id: card.id })"
            />
            <p v-if="!stack.length" class="stack-rail__empty">Drop spells here</p>
          </div>
          <small v-if="stack.length > 1" class="stack-rail__hint">Top of stack last{{ canPlay ? ' · drag to reorder' : '' }}</small>
          <form v-if="canPlay" class="stack-rail__add" @submit.prevent="addStackItem">
            <input
              v-model="stackItemName" maxlength="100" placeholder="Add, e.g. Death trigger"
              aria-label="Put a trigger or ability on the stack by name" title="Put a trigger or ability on the stack by name · Enter"
            >
          </form>
        </section>

      </div>

      <section v-if="!spectating" ref="hudEl" class="hand-dock" :class="{ 'hand-dock--idle': hudResting, 'hand-dock--asleep': hudResting && hudAsleep }" :style="{ '--hud-sink': `${hudFadeHand ? hudSink : 0}px` }" aria-label="Your hand" @dragover.prevent @drop.prevent.stop="drop($event, 'hand', you)">
        <div
          v-if="selectedCards.length" ref="selectionBar" class="selection-bar" :class="{ 'selection-bar--placed': selectionSpot }"
          :style="selectionSpot ? { left: `${selectionSpot.left}px`, top: `${selectionSpot.top}px` } : undefined"
          role="toolbar" aria-label="Selected cards" @click.stop
        >
          <strong>{{ selectedCards.length }} selected</strong>
          <template v-if="!pileSelected">
            <button type="button" :disabled="!canPlay" @click="tapSelected()">{{ selectedCards.some(card => !card.tapped) ? 'Tap' : 'Untap' }}<span class="tkey">T</span></button>
            <button
              type="button" :disabled="!canPlay || stackable.length < 2"
              :title="stackable.length < 2 ? 'Select two or more cards you can move on a battlefield (lands in the automatic row keep their row)' : 'Put them in one pile, each a little lower, so every name shows'"
              @click="stackSelected"
            >Stack</button>
            <span class="selection-bar__rule" aria-hidden="true" />
          </template>
          <button v-else type="button" :disabled="!canPlay" @click="selectionToField()">Battlefield</button>
          <button type="button" :disabled="!canPlay" @click="moveSelected('hand')">Hand</button>
          <button type="button" :disabled="!canPlay" @click="moveSelected('graveyard')">Graveyard</button>
          <button type="button" :disabled="!canPlay" @click="moveSelected('exile')">Exile</button>
          <button type="button" :disabled="!canPlay || state.bottomRemaining > 0" @click="moveSelected('library')">Library top</button>
          <button type="button" :disabled="!canPlay" @click="moveSelected('library', { bottom: true })">Library bottom</button>
          <button v-if="selectedCards.every(card => card.commander)" type="button" :disabled="!canPlay" @click="moveSelected('command')">Command zone</button>
          <span class="selection-bar__rule" aria-hidden="true" />
          <button type="button" @click="clearSelection">Clear<span class="tkey">Esc</span></button>
        </div>
        <div v-else-if="shownTo.length" class="selection-bar shown-bar" role="status" @click.stop>
          <strong>Hand shown to</strong>
          <span v-for="key in shownTo" :key="key" class="shown-bar__who">
            {{ nameOfKey(key) }}
            <button type="button" :disabled="!canPlay" :aria-label="`Stop showing your hand to ${nameOfKey(key)}`" title="Stop showing" @click="stopShowing(key)">✕</button>
          </span>
        </div>

        <!-- The HUD's corner: your portrait, name and life are on your seat. The devil opens every
             emote, aimed ones too. -->
        <section v-if="self" class="self-panel" aria-label="Emotes" @click.stop>
          <div class="emote-spot emote-spot--self">
          <button
            type="button" class="emote-spot__toggle" :class="{ 'emote-spot__toggle--open': emoteTrayOpen }" :aria-expanded="emoteTrayOpen"
            :disabled="!canEmote" aria-label="Emotes" title="Emotes (E)" @click="emoteTrayOpen = !emoteTrayOpen"
          >
            <!-- A little red devil: horns, scowling brows, gold eyes and a fanged grin. -->
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <defs>
                <radialGradient id="emote-devil-face" cx="38%" cy="32%" r="75%">
                  <stop offset="0" stop-color="#ef5a48" />
                  <stop offset="0.55" stop-color="#c0392b" />
                  <stop offset="1" stop-color="#6e140c" />
                </radialGradient>
              </defs>
              <path d="M7.2 11.5 C5.2 8.6 5 5.2 6.2 2.6 C7.4 5.4 9.4 7.4 11.8 8.4 Z" fill="#8e1f15" stroke="#2a0704" stroke-width="0.9" stroke-linejoin="round" />
              <path d="M24.8 11.5 C26.8 8.6 27 5.2 25.8 2.6 C24.6 5.4 22.6 7.4 20.2 8.4 Z" fill="#8e1f15" stroke="#2a0704" stroke-width="0.9" stroke-linejoin="round" />
              <circle cx="16" cy="18" r="12" fill="url(#emote-devil-face)" stroke="#2a0704" stroke-width="1" />
              <path d="M8.6 13.2 L14 15.6 M23.4 13.2 L18 15.6" stroke="#2a0704" stroke-width="1.9" stroke-linecap="round" />
              <path d="M10.4 16.6 L14 17.4 L13.2 19.2 Q11.2 19.2 10.4 16.6 Z" fill="#f0c35a" />
              <path d="M21.6 16.6 L18 17.4 L18.8 19.2 Q20.8 19.2 21.6 16.6 Z" fill="#f0c35a" />
              <path d="M9.4 21.4 Q16 23.4 22.6 21.4 Q20.6 27.6 16 27.6 Q11.4 27.6 9.4 21.4 Z" fill="#2a0704" />
              <path d="M11.6 22.2 L12.8 24.6 L13.8 22.6 Z M20.4 22.2 L19.2 24.6 L18.2 22.6 Z" fill="#f6ead2" />
            </svg>
          </button>
            <GamesPlayEmoteTray
              v-if="emoteTrayOpen" class="emote-spot__tray" :players="players" :you="you" :spectator="false" :disabled="!canEmote"
              @send="sendEmote" @close="emoteTrayOpen = false"
            />
          </div>
        </section>

        <!-- The fan stays centred in the middle column and squeezes together rather than grow out of it. -->
        <div ref="handFan" class="hand-fan" :class="{ 'hand-fan--discarding': randomDiscard }">
          <div
            class="hand-fan__cards" :class="{ 'hand-fan__cards--scaled': handScale !== 1 }"
            :style="{ '--fit-overlap': fitOverlap.toFixed(3), '--hand-scale': handScale }"
            @wheel="scaleHand" @mousedown.middle.prevent="resetHandScale"
          >
            <template v-for="(slot, index) in opening ? [] : fanSlots" :key="slot.key">
              <div v-if="slot.gap" class="hand-fan__gap" :style="slot.style" aria-hidden="true" />
              <div
                v-else class="hand-fan__slot"
                :class="{
                  'hand-fan__slot--dragging': carrying.has(slot.card.id),
                  'hand-fan__slot--lifted': slot.lifted,
                  'hand-fan__slot--marked': Boolean(marks[slot.card.id]) && !randomDiscard,
                  'hand-fan__slot--lit': randomDiscard?.lit === index,
                  'hand-fan__slot--picked': randomDiscard?.landed && randomDiscard.lit === index,
                }"
                :data-card-id="slot.card.id" :style="slot.style"
              >
                <GamesPlayCard
                  :card="fanFace(slot.card)" :movable="canPlay && !randomDiscard"
                  @click.stop="openMenu(slot.card, $event); settleHandCard($event)"
                  @contextmenu.prevent.stop="openMenu(slot.card, $event); settleHandCard($event)"
                  @mouseenter="hover(slot.card)" @mouseleave="hover(null)" @dragstart="startDrag(slot.card, $event)"
                />
                <span
                  v-if="marks[slot.card.id] && !randomDiscard" class="hand-mark"
                  :title="`${nameOfKey(marks[slot.card.id]!)} marked this card`"
                >{{ nameOfKey(marks[slot.card.id]!) }}</span>
              </div>
            </template>
            <p v-if="!hand.length" class="hand-fan__empty" @contextmenu.prevent.stop="openHandMenu">Your hand is empty</p>
            <p v-else-if="opening" class="hand-fan__empty">Opening hand</p>
          </div>
        </div>


        <i ref="lookReach" class="look-zone__reach" aria-hidden="true" />
        <section
          class="look-zone" :class="{ 'look-zone--active': looking.length, 'look-zone--open': looking.length || (lookNear && dragging && canPlay) }" aria-label="Scry zone"
          @dragover.prevent @drop.prevent.stop="drop($event, 'look', you)"
        >
          <header>
            <h2>{{ lookMode === 'surveil' ? 'Surveil' : lookMode === 'scry' ? 'Scry' : 'Scry zone' }} <span>{{ looking.length }}</span></h2>
            <input v-model.number="peekCount" type="number" min="1" max="100" aria-label="How many cards to scry or surveil">
            <button type="button" :disabled="!canPlay || !self?.libraryCount || state.bottomRemaining > 0" @click="look('scry')">Scry</button>
            <button type="button" :disabled="!canPlay || !self?.libraryCount || state.bottomRemaining > 0" @click="look('surveil')">Surveil</button>
          </header>
          <!-- Where there is room beside Pass turn the zone reaches up to the top of the hand and the
               cards lie in it; otherwise only the controls sit in the row and the cards rise above them. -->
          <div class="look-zone__body">
          <div v-if="looking.length" class="look-zone__cards" @wheel="scrollLook">
            <div v-for="card in looking" :key="card.id" class="look-zone__slot">
              <GamesPlayCard
                :card="card" :movable="canPlay"
                @click.stop="openMenu(card, $event)" @contextmenu.prevent.stop="openMenu(card, $event)"
                @mouseenter="hover(card)" @mouseleave="hover(null)" @dragstart="startDrag(card, $event)"
              />
              <div class="look-zone__actions">
                <button type="button" class="look-zone__top" :disabled="!canPlay" title="On top of your library" @click="placeLooked(card, 'top')">Top</button>
                <button v-if="lookMode !== 'surveil'" type="button" class="look-zone__bottom" :disabled="!canPlay" title="On the bottom of your library" @click="placeLooked(card, 'bottom')">Bot</button>
                <button v-if="lookMode !== 'scry'" type="button" class="look-zone__yard" :disabled="!canPlay" title="Into your graveyard" @click="placeLooked(card, 'graveyard')">Yard</button>
              </div>
            </div>
          </div>
          <p v-else class="look-zone__empty">Scry, surveil or drop cards here</p>
          </div>
        </section>

        <div class="hand-bar">
          <h2 title="Right-click your hand for more: discard at random, show it to a player" @contextmenu.prevent.stop="openHandMenu">Hand <span>{{ hand.length }}</span></h2>
          <button
            type="button" class="hand-bar__more" :disabled="!canPlay || opening || Boolean(randomDiscard)" aria-label="Hand actions" title="Hand actions: discard at random, show your hand"
            @click.stop="openHandMenu" @contextmenu.prevent.stop="openHandMenu"
          >⋯</button>
          <span class="hand-bar__rule" aria-hidden="true" />
          <button type="button" :disabled="!canPlay" @click="act({ type: 'untap' })">Untap all</button>
          <button type="button" :disabled="!canPlay || !self?.libraryCount || state.bottomRemaining > 0" @click="act({ type: 'draw' })">Draw</button>
          <button type="button" :disabled="!canPlay" @click="openLibrarySearch">{{ library ? 'Close library' : 'Search library' }}</button>
          <button type="button" :disabled="!canPlay" @click="act({ type: 'shuffle' })">Shuffle</button>
          <span class="hand-bar__rule" aria-hidden="true" />
        </div>
      </section>

      <div v-if="opening" class="opening" @click.stop>
        <section class="opening__panel" aria-label="Opening hand">
          <p class="opening__eyebrow">{{ state.kept ? 'London mulligan' : self?.mulligans ? `Mulligan ${self.mulligans}` : 'Opening hand' }}</p>
          <h2>{{ state.kept ? `Put ${state.bottomRemaining} card${state.bottomRemaining === 1 ? '' : 's'} on the bottom` : 'Keep this hand?' }}</h2>
          <p class="opening__note">{{ openingNote }}</p>
          <div class="opening__cards" :class="{ 'opening__cards--choosing': state.kept }">
            <div v-for="slot in fan" :key="slot.card.id" class="opening__slot" :style="slot.style">
              <GamesPlayCard
                :card="shown(slot.card)" :movable="false"
                @click.stop="state.kept && toBottom(slot.card)" @contextmenu.prevent.stop
                @mouseenter="hover(slot.card)" @mouseleave="hover(null)"
              />
              <button v-if="state.kept" type="button" class="opening__bottom" :disabled="!canPlay" @click="toBottom(slot.card)">To bottom</button>
            </div>
          </div>
          <div v-if="!state.kept" class="opening__actions">
            <button type="button" class="tbtn--primary" :disabled="!canPlay" @click="act({ type: 'keep' })">Keep hand</button>
            <button type="button" :disabled="!canPlay" @click="act({ type: 'mulligan' })">Mulligan</button>
          </div>
        </section>
      </div>

      <!-- Every connected player confirms before the game resets. -->
      <div v-if="restartVoting" class="vote" @click.stop>
        <section class="vote__panel" role="alertdialog" aria-labelledby="restart-vote-title" aria-describedby="restart-vote-body">
          <p class="opening__eyebrow">Restart requested</p>
          <h2 id="restart-vote-title">{{ restartAsker }} wants to restart the game</h2>
          <p id="restart-vote-body" class="opening__note">
            All cards go back, life resets to 40 and everyone draws a new opening hand. Every player at the table has to agree.
          </p>
          <div class="opening__actions">
            <button type="button" class="tbtn--danger" :disabled="!connected" @click="voteRestart(true)">Restart the game</button>
            <button type="button" class="tbtn--primary" :disabled="!connected" @click="voteRestart(false)">Keep playing</button>
          </div>
        </section>
      </div>
      <div v-else-if="restartVote && restartVote.required.includes(you)" class="vote-banner" role="status" @click.stop>
        <span>Restart: waiting for {{ restartWaitingOn.join(', ') }} to confirm</span>
        <button type="button" :disabled="!connected" @click="voteRestart(false)">{{ restartVote.by === you ? 'Withdraw' : 'Cancel restart' }}</button>
      </div>

      <!-- Every connected player confirms the result before it is recorded. -->
      <div v-if="finishVoting && finishVote" class="vote" @click.stop>
        <section class="vote__panel" role="alertdialog" aria-labelledby="finish-vote-title" aria-describedby="finish-vote-body">
          <p class="opening__eyebrow">Result proposed</p>
          <h2 id="finish-vote-title">{{ finishAsker }} wants to finish the game</h2>
          <ol class="vote__standings">
            <li v-for="result in finishStandings" :key="result.key">
              <strong>{{ result.placement }}.</strong> {{ result.name }}
              <span v-if="result.by">eliminated by {{ result.by }}</span>
            </li>
          </ol>
          <p id="finish-vote-body" class="opening__note">
            {{ players.length >= MIN_RECORDED_PLAYERS
              ? 'The game is recorded with these places once every player at the table confirms them.'
              : 'The game ends once every player at the table confirms. Games with two players are not recorded.' }}
          </p>
          <template v-if="players.length >= MIN_RECORDED_PLAYERS">
            <figure v-for="(comment, index) in finishVote.comments ?? []" :key="index" class="vote__comment">
              <blockquote><GamesGameCommentText :text="comment.text" :players="playerNames" /></blockquote>
              <figcaption>{{ displayName(comment.author) }}</figcaption>
            </figure>
            <GamesGameCommentField
              v-model="finishComment" :players="playerNames" :cards="commanderNames" :disabled="!connected"
              label="Your comment (optional)"
            />
          </template>
          <div class="opening__actions">
            <button type="button" class="tbtn--primary" :disabled="!connected" @click="voteFinish(true)">Confirm result</button>
            <button type="button" :disabled="!connected" @click="voteFinish(false)">Reject</button>
          </div>
        </section>
      </div>
      <div v-else-if="finishVote && finishVote.required.includes(you)" class="vote-banner" role="status" @click.stop>
        <span>Result: waiting for {{ finishWaitingOn.join(', ') }} to confirm</span>
        <button type="button" :disabled="!connected" @click="voteFinish(false)">{{ finishVote.by === you ? 'Withdraw' : 'Reject result' }}</button>
      </div>

      <aside
        v-if="pile" v-draggable-panel="'pile'" class="table-panel pile-panel" :aria-label="pile.title"
        :style="{ '--card-w': `${Math.round(PILE_CARD_W * pileScale)}px` }" @click.stop
      >
        <header>
          <h2>{{ pile.title }} <span>{{ pile.cards.length }}</span></h2>
          <button type="button" class="table-close" aria-label="Close" title="Close" @click="closePile">×</button>
        </header>
        <div class="pile-panel__tools">
          <input v-model="libraryFilter" :aria-label="`Search ${pile.title.toLowerCase()} by card name, type or text`" placeholder="Search name, type or text">
          <label class="pile-card-size" title="Card size (double-click to reset)" @dblclick="pileScale = 1">
            <svg viewBox="0 0 20 20" aria-hidden="true" class="pile-card-size__icon pile-card-size__icon--small">
              <rect x="6.5" y="5" width="7" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="1.5" />
            </svg>
            <input
              v-model.number="pileScale" type="range" class="pile-card-size__range" aria-label="Card size"
              :min="PILE_SCALE_MIN" :max="PILE_SCALE_MAX" step="0.05"
            >
            <svg viewBox="0 0 20 20" aria-hidden="true" class="pile-card-size__icon">
              <rect x="4" y="1.5" width="12" height="17" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" />
            </svg>
          </label>
        </div>
        <p class="pile-panel__order">Top card first</p>
        <ol class="pile-cards">
          <li v-for="{ card, position } in pileCards" :key="card.id">
            <GamesPlayCard
              :card="card" :movable="canPlay && mine(card)"
              @click.stop="openMenu(card, $event)" @contextmenu.prevent.stop="openMenu(card, $event)"
              @mouseenter="hover(card)" @mouseleave="hover(null)" @dragstart="startDrag(card, $event)"
            />
            <span>{{ position }}</span>
          </li>
        </ol>
        <p v-if="!pileCards.length" class="pile-panel__order">No cards</p>
      </aside>

      <!-- The game log and the temporary logs dragged out of it by a player's name. -->
      <Teleport v-for="win in logWindows" :key="win.id" defer to=".board-log-layer" :disabled="win.lock?.on !== 'table'">
      <aside
        :ref="element => setLogPanel(win.id, element)" v-draggable-panel="win.id" class="table-panel log-panel"
        :class="{ 'log-panel--temp': win.id !== mainLog.id, 'log-panel--locked': win.lock, 'log-panel--table': win.lock?.on === 'table' }"
        :style="win.lock?.on === 'table' ? { '--lock-x': `${win.lock.x}px`, '--lock-y': `${win.lock.y}px`, '--lock-scale': win.lock.scale } : {}"
        :data-panel-locked="win.lock ? '' : undefined" :aria-label="win.id === mainLog.id ? 'Game log' : `Log of ${filterLabel(win)}`"
        @click.stop @pointerdown="logPress(win, $event)" @pointerup="measureLogOverTable(win.id)" @wheel="logWheel(win, $event)"
      >
        <header>
          <h2>Log <span>{{ linesOf(win).length }}</span></h2>
          <div class="log-tools">
            <button
              type="button" class="log-tool" :class="{ 'log-tool--on': win.filter.length }" :aria-expanded="logFilterOpen.has(win.id)" :aria-controls="`${win.id}-filter`"
              title="Only show the lines of some players" @click="toggleLogFilter(win)"
            >{{ filterLabel(win) }} <span aria-hidden="true">▾</span></button>
            <button
              type="button" class="log-tool log-tool--icon" :class="{ 'log-tool--on': win.lock }" :aria-pressed="Boolean(win.lock)"
              :aria-label="win.lock ? 'Unlock the log' : 'Lock the log'" :title="logLockTitle(win)"
              @mouseenter="measureLogOverTable(win.id)" @click="toggleLogLock(win)"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5">
                <rect x="3" y="7" width="10" height="7" rx="1" />
                <path :d="win.lock ? 'M5 7V5a3 3 0 0 1 6 0v2' : 'M5 7V5a3 3 0 0 1 5.8-1'" />
              </svg>
            </button>
            <button
              type="button" class="table-close" :aria-label="win.id === mainLog.id ? 'Close' : 'Close this log for good'"
              :title="win.id === mainLog.id ? 'Close' : 'Close this log for good'" @click="closeLog(win)"
            >×</button>
          </div>
        </header>
        <fieldset v-if="logFilterOpen.has(win.id)" :id="`${win.id}-filter`" class="log-filter">
          <legend>Show the lines of</legend>
          <label><input type="checkbox" :checked="!win.filter.length" @change="showEveryone(win, $event)"> Everyone</label>
          <label v-for="player in players" :key="player.key">
            <input v-model="win.filter" type="checkbox" :value="player.name"> {{ displayName(player.name) }}<template v-if="player.key === you"> (you)</template>
          </label>
        </fieldset>
        <ol :ref="element => setLogList(win.id, element)" class="log-list">
          <li
            v-for="entry in linesOf(win)" :key="entry.id" :class="{ 'log-list__turn': entry.kind === 'turn', 'log-list__table': entry.kind === 'table', 'log-list__active': entry.active && !entry.kind }"
            :title="entry.kind === 'turn' ? `${entry.by} ${entry.parts.map(part => typeof part === 'string' ? part : part.card).join('')}` : entry.kind === 'table' ? 'From the table settings, not the game' : entry.active ? `${entry.by} is on turn` : undefined"
          >
            <time :datetime="new Date(entry.at).toISOString()">{{ logTime.format(entry.at) }}</time>
            <p>
              <GamesPlayPingIcon v-if="entry.ping" :kind="entry.ping" :title="entry.ping === 'all' ? 'With Ping all' : 'With Ping opponents'" />
              <strong
                class="log-name" :class="{ 'log-list__on-turn': entry.kind === 'turn' && entry.by === entry.turn, 'log-name--more': entry.details?.length }"
                :title="entry.details?.length ? `Click to ${logDetailsOpen.has(entry.id) ? 'hide' : 'show'} which cards; drag out for a log of only ${entry.by}` : `Drag out for a log of only ${entry.by}`"
                :aria-expanded="entry.details?.length ? logDetailsOpen.has(entry.id) : undefined"
                @pointerdown="pressLogName(entry.name, $event, entry.details?.length ? () => toggleLogDetails(entry.id) : undefined)"
              >{{ entry.by }}</strong>
              {{ ' ' }}<template v-for="(part, index) in entry.parts" :key="index">
                <template v-if="typeof part === 'string' && entry.kind === 'turn'">
                  <template v-for="(piece, at) in turnPieces(part, entry.turn)" :key="at">
                    <mark
                      v-if="piece.mark" class="log-list__on-turn log-name" :title="`Drag out for a log of only ${piece.text}`"
                      @pointerdown="pressLogName(entry.turnName, $event)"
                    >{{ piece.text }}</mark>
                    <template v-else>{{ piece.text }}</template>
                  </template>
                </template>
                <template v-else-if="typeof part === 'string'">{{ part }}</template>
                <span v-else class="log-card" @mouseenter="logCard = part" @mouseleave="logCard = undefined">{{ part.card }}</span>
              </template>
              <span v-if="entry.repeat > 1" class="log-list__repeat" :title="`${entry.repeat} times in a row`">×{{ entry.repeat }}</span>
            </p>
            <ul v-if="entry.details?.length && logDetailsOpen.has(entry.id)" class="log-list__details">
              <li v-for="(item, at) in entry.details" :key="at">
                <template v-for="(part, index) in item" :key="index">
                  <template v-if="typeof part === 'string'">{{ part }}</template>
                  <span v-else class="log-card" @mouseenter="logCard = part" @mouseleave="logCard = undefined">{{ part.card }}</span>
                </template>
              </li>
            </ul>
          </li>
        </ol>
        <p v-if="!linesOf(win).length" class="pile-panel__order">{{ fullLog.length ? 'Nothing by these players yet' : 'Nothing has happened yet' }}</p>
      </aside>
      </Teleport>

      <!-- Chats dragged out of the chat window by their portrait or name, each in a window of its own. -->
      <Teleport v-for="win in tableChats" :key="win.id" defer to=".board-log-layer" :disabled="win.lock?.on !== 'table'">
        <UIChatWindow
          :ref="chat => setChatPanel(win.id, chat)" :place="win.id" :chat-key="win.key" :chat-name="win.name"
          class="table-chat" :class="{ 'table-chat--locked': win.lock, 'table-chat--table': win.lock?.on === 'table' }"
          :style="win.lock?.on === 'table' ? { '--lock-x': `${win.lock.x}px`, '--lock-y': `${win.lock.y}px`, '--lock-scale': win.lock.scale } : {}"
          :data-panel-locked="win.lock ? '' : undefined"
          @close="closeTableChat(win)" @click.stop @pointerdown="logPress(win, $event)" @pointerup="measureLogOverTable(win.id)" @wheel="logWheel(win, $event)"
        >
          <template #channel>
            <label v-if="!spectating" class="public-spectators" title="Any player can switch it, for everyone at the table">
              <input type="checkbox" :checked="spectatorsWrite" :disabled="!connected" @change="setSpectatorsWrite"> Spectators may write
            </label>
          </template>
          <template #tools>
            <button
              type="button" class="log-tool log-tool--icon" :class="{ 'log-tool--on': win.lock }" :aria-pressed="Boolean(win.lock)"
              :aria-label="win.lock ? 'Unlock this chat window' : 'Lock this chat window'" :title="logLockTitle(win)"
              @mouseenter="measureLogOverTable(win.id)" @click="toggleLogLock(win)"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5">
                <rect x="3" y="7" width="10" height="7" rx="1" />
                <path :d="win.lock ? 'M5 7V5a3 3 0 0 1 6 0v2' : 'M5 7V5a3 3 0 0 1 5.8-1'" />
              </svg>
            </button>
          </template>
        </UIChatWindow>
      </Teleport>

      <form
        v-if="tokenOpen" ref="tokenForm" class="table-panel token-panel"
        :style="{ left: `${tokenPosition.left}px`, bottom: `${tokenPosition.bottom}px` }"
        @submit.prevent="createToken" @click.stop
      >
        <header><h2>Create token</h2><button type="button" class="table-close" aria-label="Close" title="Close" @click="tokenOpen = false">×</button></header>
        <label><span>Name</span><input v-model="tokenName" maxlength="100" required></label>
        <label><span>Power, toughness, or abilities</span><textarea v-model="tokenNote" maxlength="500" rows="2" /></label>
        <button type="submit" class="tbtn--primary">Add to battlefield</button>
      </form>

      <form
        v-if="nodeForm" v-draggable-panel class="table-panel node-panel"
        :style="{ left: `${nodeForm.left}px`, top: `${nodeForm.top}px` }"
        @submit.prevent="saveNode" @click.stop
      >
        <header><h2>{{ nodeForm.id ? 'Edit area' : 'New area' }}</h2><button type="button" class="table-close" aria-label="Close" title="Close" @click="nodeForm = undefined">×</button></header>
        <label>
          <span>Text shown in the area</span>
          <textarea
            ref="nodeInput" v-model="nodeForm.text" :maxlength="AREA_TEXT_MAX" rows="1" placeholder="e.g. +1/+1 for creatures here"
            title="Enter saves · Shift+Enter starts a new line"
            @input="fitNodeInput" @keydown.enter.exact.prevent="saveNode"
          />
        </label>
        <p v-if="nodeForm.id" class="node-panel__hint">Drag the area's edges or corners on the table to resize it.</p>
        <button type="submit" class="tbtn--primary" :disabled="!canPlay">{{ nodeForm.id ? 'Save' : 'Create area' }}</button>
      </form>

      <div v-if="marqueeStyle" class="marquee" :style="marqueeStyle" aria-hidden="true" />
      <div v-if="nodeDraftStyle || nodePendingStyle" class="marquee marquee--node" :style="nodeDraftStyle ?? nodePendingStyle" aria-hidden="true" />

      <GamesPlayFinishDialog
        v-if="finishOpen" :players="players" :cards="cards" :connected="connected" :recording="recording" :message="message"
        :can-discard="isAdmin" :needs-confirm="finishNeedsConfirm"
        @cancel="finishOpen = false" @submit="finishGame" @discard="discardGame"
      />

      <GamesPlayCursors
        ref="cursorLayer" :players="players" :you="you" :cards="allVisibleCards" :viewport="viewport"
        @lifted="remoteLifted = $event"
      />
      <GamesPlayEmotes ref="emoteLayer" :players="players" :you="you" :viewport="viewport" />
      <!-- The One Ring burns, or someone kept it (server/utils/oneRing). -->
      <GamesOneRingEvent :event="state?.ringEvent" />

      <GamesPlayIntro
        v-if="introFighters" :fighters="introFighters" :volume="introVolume" :prime="sound.prime" :stage="sound.stage"
        @done="introFighters = undefined"
      />

      <!-- Someone ends their turn: a last chance to act before it passes. -->
      <Teleport to="body">
        <Transition name="end-step">
          <div v-if="endStepAsking" class="end-step" @click.stop @pointerdown.stop @contextmenu.prevent>
            <section class="end-step__plate" role="alertdialog" aria-modal="true" aria-labelledby="end-step-title" aria-describedby="end-step-body">
              <p id="end-step-title" class="end-step__who">{{ nameOfKey(endStep?.by ?? '') || 'A player' }} wants to end their turn</p>
              <p id="end-step-body" class="end-step__ask">Do you want to play something in their <strong>End step</strong>?</p>
              <div class="end-step__actions">
                <button type="button" class="tbtn--danger" :disabled="!connected" @click="answerEndStep(true)">Yes, wait for me</button>
                <button type="button" class="tbtn--primary" :disabled="!connected" @click="answerEndStep(false)">No, go on</button>
              </div>
            </section>
            <span class="end-step__time" :style="{ animationDuration: `${endStepLeftMs}ms` }" aria-hidden="true" />
          </div>
        </Transition>
      </Teleport>
      <div v-if="youRespond || endStepHeld" class="vote-banner vote-banner--centre" role="status" @click.stop>
        <span v-if="youRespond">You are responding in {{ nameOfKey(endStep?.by ?? '') }}'s end step</span>
        <span v-else>{{ endStepResponders.join(', ') }} {{ endStepResponders.length === 1 ? 'responds' : 'respond' }} in the end step</span>
        <button v-if="youRespond" type="button" :disabled="!connected" @click="answerEndStep(false)">Done, go on</button>
      </div>

      <!-- For the banner's second: a faint wash of the colour of the player on turn over the whole
           screen, and on your own turn a flame in your colour running once round its edge. -->
      <div
        v-if="turnWash" :key="turnWash.id" class="turn-wash" :class="{ 'turn-wash--yours': turnWash.yours }"
        :style="{ '--turn-color': turnWash.color }" aria-hidden="true"
      />
      <Transition name="turn-banner">
        <div
          v-if="turnBanner" :key="turnBanner.id" class="turn-banner" :class="{ 'turn-banner--yours': turnBanner.yours }"
          :style="{ '--turn-color': turnBanner.color }" role="status" aria-live="polite"
        >
          <div class="turn-banner__plate">
            <small>Turn {{ turnBanner.number }}</small>
            <strong>{{ turnBanner.yours ? 'Your turn' : `${turnBanner.name}'s turn` }}</strong>
          </div>
        </div>
      </Transition>

      <TransitionGroup v-if="toasts.length" tag="ol" name="toast" class="table-toasts" aria-live="polite">
        <li v-for="toast in toasts" :key="toast.id" class="table-toast">
          <span class="table-toast__die" aria-hidden="true">◆</span>
          <span><strong v-if="toast.by">{{ toast.by }}</strong> {{ toast.text }}</span>
        </li>
      </TransitionGroup>

      <aside
        v-if="menuCard" ref="cardMenuEl" class="table-panel card-menu" aria-label="Card actions"
        :style="{ left: `${menu.x}px`, top: `${menu.y}px` }" @click.stop @contextmenu.prevent
      >
        <header><h2>{{ menuCard.name || 'Face-down card' }}</h2><button type="button" class="table-close" aria-label="Close" title="Close" @click="closeMenu">×</button></header>
        <p v-if="menuCard.note">{{ menuCard.note }}</p>
        <!-- Your own permanents list their counters in the Counters section below. -->
        <p v-if="menuCard.counters?.length && !(canPlay && mine(menuCard) && menuCard.zone === 'battlefield')">
          {{ menuCard.counters.map(formatCounter).join(' · ') }}
        </p>
        <div v-if="menuCard.commander" class="card-menu__tax">
          <span>Commander tax <strong>+{{ (menuCard.casts ?? 0) * 2 }}</strong> <small>({{ menuCard.casts ?? 0 }} cast{{ menuCard.casts === 1 ? '' : 's' }})</small></span>
          <template v-if="canPlay && mine(menuCard)">
            <button type="button" aria-label="Remove one commander cast" :disabled="!menuCard.casts" @click="act({ type: 'tax', id: menuCard.id, delta: -1 })">−</button>
            <button type="button" aria-label="Add one commander cast" @click="act({ type: 'tax', id: menuCard.id, delta: 1 })">+</button>
          </template>
        </div>
        <div v-if="canPlay" class="card-menu__actions">
          <button v-if="menuCard.name" type="button" @click="copyCard(menuCard); closeMenu()">Copy<span class="tkey">Ctrl+C</span></button>
          <button
            v-if="clipboard" type="button" :aria-label="`Paste ${clipboard.name} on your battlefield`"
            @mouseenter="pasteHover = true" @mouseleave="pasteHover = false" @click="pasteCard(); closeMenu()"
          >Paste<span class="tkey">Ctrl+V</span></button>
          <button v-if="menuCard.zone === 'hand' && menuCard.backImage" type="button" @click="toggleBack(menuCard)">
            Show {{ handBack.has(menuCard.id) ? 'front' : 'back' }}<span class="tkey">F</span>
          </button>
        </div>
        <div v-if="canPlay && menuCard.zone === 'hand' && menuCard.owner === you" class="card-menu__actions card-menu__hand">
          <button type="button" @click="discardAtRandom">Discard at random</button>
          <button type="button" :disabled="!revealTargets.length" @click.stop="openHandMenu">Show hand…</button>
        </div>
        <div v-if="canPlay && menuCard.zone === 'stack' && menuCard.name" class="card-menu__actions">
          <button type="button" @click="act({ type: 'clone', id: menuCard.id, zone: 'stack' }); closeMenu()">Copy onto the stack</button>
        </div>
        <div v-if="canPlay && menuCard.zone === 'stack' && stack.length > 1" class="card-menu__actions">
          <button
            type="button" :disabled="stack.at(-1)?.id === menuCard.id"
            @click="placeOnStack(menuCard, stack.findIndex(entry => entry.id === menuCard?.id) + 1)"
          >Up the stack</button>
          <button
            type="button" :disabled="stack[0]?.id === menuCard.id"
            @click="placeOnStack(menuCard, stack.findIndex(entry => entry.id === menuCard?.id) - 1)"
          >Down the stack</button>
        </div>
        <template v-if="canPlay && editable(menuCard)">
          <div class="card-menu__actions">
            <button v-if="menuCard.zone === 'battlefield'" type="button" @click="cardAction('tap')">{{ menuCard.tapped ? 'Untap' : 'Tap' }}<span class="tkey">T</span></button>
            <button v-if="['battlefield', 'exile', 'stack', 'highlight'].includes(menuCard.zone)" type="button" :title="menuCard.faceDown ? 'Turn it face up' : 'Turn it face down'" @click="cardAction('flip')">Flip<span class="tkey">F</span></button>
            <button
              v-if="!menuCard.ability && mine(menuCard)" type="button" :disabled="state.bottomRemaining > 0"
              :title="menuCard.zone === 'highlight' ? 'Back to where it was taken from' : 'Hold it up large over your battlefield, for everyone to see'"
              @click="highlightCard(menuCard)"
            >{{ menuCard.zone === 'highlight' ? 'Put back' : 'Highlight' }}<span class="tkey">H</span></button>
            <button v-if="menuCard.backImage && !menuCard.faceDown && ['battlefield', 'stack'].includes(menuCard.zone)" type="button" @click="cardAction('transform')">Transform<span class="tkey">Shift+F</span></button>
            <button v-if="menuCard.token" type="button" class="tbtn--danger" @click="act({ type: 'delete', id: menuCard.id }); closeMenu()">{{ menuCard.ability ? 'Remove from the stack' : 'Delete token' }}<span class="tkey">Del</span></button>
            <button
              v-for="token in mine(menuCard) ? tokensOf(menuCard) : []" :key="token.id" type="button"
              @click="createTokenFrom(menuCard, token); closeMenu()"
            >+ {{ token.name }} token</button>
          </div>
          <details v-if="!menuCard.ability">
            <summary>Move card</summary>
            <div class="card-menu__actions">
              <button
                v-for="zone in (Object.keys(PLAY_ZONES) as PlayZone[]).filter(zone => zone !== menuCard?.zone && zone !== 'library' && zone !== 'look' && zone !== 'highlight' && (zone !== 'command' || menuCard?.commander))"
                :key="zone" type="button" @click="moveFromMenu(zone)"
              >{{ PLAY_ZONES[zone] }}</button>
              <button v-if="!state.bottomRemaining" type="button" @click="moveFromMenu('library')">Library top</button>
              <button type="button" @click="moveFromMenu('library', { bottom: true })">Library bottom</button>
              <button v-if="menuCard.zone === 'hand'" type="button" @click="moveFromMenu('battlefield', { faceDown: true })">Play face down</button>
              <button v-if="menuCard.zone !== 'exile'" type="button" @click="moveFromMenu('exile', { faceDown: true })">Exile face down</button>
            </div>
          </details>
          <details v-if="menuCard.zone === 'battlefield'" open>
            <summary>Counters</summary>
            <div v-for="preset in PT_COUNTERS" :key="preset" class="card-menu__counter">
              <span>{{ preset === '+1/+1' ? '+1/+1' : '−1/−1' }}</span>
              <strong>{{ menuCard.counters?.find(entry => entry.name === preset)?.value ?? 0 }}</strong>
              <button type="button" :aria-label="`Remove one ${preset} counter`" @click="counter(-1, preset)">−</button>
              <button type="button" :aria-label="`Add one ${preset} counter`" @click="counter(1, preset)">+</button>
            </div>
            <div v-for="entry in otherCounters" :key="entry.name" class="card-menu__counter">
              <span>{{ entry.name }}</span>
              <strong>{{ entry.value }}</strong>
              <button type="button" :aria-label="`Remove one ${entry.name} counter`" @click="counter(-1, entry.name)">−</button>
              <button type="button" :aria-label="`Add one ${entry.name} counter`" @click="counter(1, entry.name)">+</button>
            </div>
            <form class="card-menu__actions" @submit.prevent="addCounter">
              <input v-model="counterName" maxlength="40" placeholder="New counter, e.g. Loyalty" aria-label="New counter name">
              <button type="submit" :disabled="!counterName.trim()">Add</button>
            </form>
          </details>
          <details v-if="menuCard.zone === 'battlefield'" :open="Boolean(menuCard.pt)">
            <summary>Power / toughness</summary>
            <form class="card-menu__pt" @submit.prevent="setBasePt()">
              <input v-model="basePower" maxlength="4" placeholder="Power" aria-label="Base power">
              <span aria-hidden="true">/</span>
              <input v-model="baseToughness" maxlength="4" placeholder="Toughness" aria-label="Base toughness">
              <button type="submit" :disabled="!ptValid" title="Set the base power and toughness: a number, *, X or e.g. 1+*">Set</button>
              <button v-if="menuCard.pt" type="button" class="tbtn--danger" title="Back to the printed power and toughness" @click="setBasePt(true)">Clear</button>
            </form>
          </details>
          <details @toggle="focusNote">
            <summary>Edit note</summary>
            <textarea v-model="note" aria-label="Card note" maxlength="500" rows="2" />
            <button type="button" @click="act({ type: 'note', id: menuCard.id, note }); closeMenu()">Save note</button>
          </details>
        </template>
      </aside>

      <aside
        v-if="libraryMenu && canPlay" ref="libraryMenuEl" class="table-panel card-menu library-menu" aria-label="Library actions"
        :style="{ left: `${libraryMenu.x}px`, top: `${libraryMenu.y}px` }" @click.stop @contextmenu.prevent
      >
        <header>
          <h2>Your library <span>{{ self?.libraryCount ?? 0 }}</span></h2>
          <button type="button" class="table-close" aria-label="Close" title="Close" @click="closeMenu">×</button>
        </header>
        <div class="card-menu__actions">
          <button type="button" :disabled="libraryBusy" @click="libraryAction(() => act({ type: 'draw' }))">Draw<span class="tkey">D</span></button>
          <button type="button" @click="libraryAction(() => act({ type: 'shuffle' }))">Shuffle</button>
          <button type="button" @click="libraryAction(() => (library ? closePile() : view('library', you)))">{{ library ? 'Close library' : 'Search library' }}</button>
        </div>
        <form class="card-menu__actions library-menu__look" @submit.prevent="libraryAction(() => look('scry'))">
          <input v-model.number="peekCount" type="number" min="1" max="100" aria-label="How many cards to scry, surveil or mill">
          <button type="submit" class="library-menu__scry" :disabled="libraryBusy">Scry</button>
          <button type="button" class="library-menu__surveil" :disabled="libraryBusy" @click="libraryAction(() => look('surveil'))">Surveil</button>
          <button type="button" class="library-menu__mill" :disabled="libraryBusy" @click="libraryAction(() => act({ type: 'mill', count: cardCount(peekCount) }))">Mill</button>
        </form>
        <details open>
          <summary>Search for a basic land</summary>
          <p v-if="!libraryBasics.length" class="library-menu__empty">No basic lands left in your library.</p>
          <div v-for="basic in libraryBasics" :key="basic.name" class="card-menu__counter library-menu__basic">
            <span :title="`Search your library for a basic ${basic.name}, then shuffle`">{{ basic.name }} <small>×{{ basic.count }}</small></span>
            <button type="button" :disabled="libraryBusy" :aria-label="`Put a ${basic.name} from your library into your hand, then shuffle`" @click="fetchBasic(basic.name, 'hand')">Hand</button>
            <button type="button" :disabled="libraryBusy" :aria-label="`Put a ${basic.name} from your library onto the battlefield, then shuffle`" @click="fetchBasic(basic.name, 'battlefield')">Battlefield</button>
          </div>
        </details>
      </aside>

      <AdminDialog
        id="library-search" :open="librarySearchOpen && canPlay" wide eyebrow="Your library" title="Search your library"
        @close="librarySearchOpen = false"
      >
        <p class="admin-dialog__note">
          {{ libraryBasics.length ? 'Take a basic land: your library is shuffled afterwards.' : 'No basic lands left in your library.' }}
        </p>
        <ul v-if="libraryBasics.length" class="library-search__basics">
          <li v-for="basic in libraryBasics" :key="basic.name" class="library-search__basic">
            <div class="library-search__card" :title="basic.name">
              <img v-if="basic.image" :src="basic.image" :alt="basic.name" loading="lazy">
              <span v-else class="library-search__name">{{ basic.name }}</span>
              <span class="library-search__count">×{{ basic.count }}</span>
            </div>
            <button
              type="button" class="admin-dialog__btn admin-dialog__btn--primary" :disabled="libraryBusy"
              :aria-label="`Put a ${basic.name} from your library into your hand, then shuffle`" @click="fetchBasicFromSearch(basic.name, 'hand')"
            >Hand</button>
            <button
              type="button" class="admin-dialog__btn" :disabled="libraryBusy"
              :aria-label="`Put a ${basic.name} from your library onto the battlefield, then shuffle`" @click="fetchBasicFromSearch(basic.name, 'battlefield')"
            >Battlefield</button>
          </li>
        </ul>
        <p class="admin-dialog__notice library-search__notice">
          Searching freely shows every card in your library in its current order. Shuffle your library afterwards.
        </p>
        <template #actions>
          <button type="button" class="admin-dialog__btn" @click="librarySearchOpen = false">Cancel</button>
          <button type="button" class="admin-dialog__btn admin-dialog__btn--primary" @click="searchFreely">Search freely</button>
        </template>
      </AdminDialog>

      <aside
        v-if="handMenu && canPlay" ref="handMenuEl" class="table-panel card-menu hand-menu" aria-label="Hand actions"
        :style="{ left: `${handMenu.x}px`, top: `${handMenu.y}px` }" @click.stop @contextmenu.prevent
      >
        <header>
          <h2>Your hand <span>{{ hand.length }}</span></h2>
          <button type="button" class="table-close" aria-label="Close" title="Close" @click="closeMenu">×</button>
        </header>
        <div class="card-menu__actions">
          <button type="button" :disabled="!hand.length" title="The table picks one card of your hand at random and puts it into your graveyard" @click="discardAtRandom">Discard at random</button>
          <button type="button" class="tbtn--danger" :disabled="!hand.length" title="Put every card in your hand into your graveyard" @click="discardHand">Discard hand</button>
        </div>
        <form class="hand-menu__show" @submit.prevent="revealHand">
          <label>
            <span>Show your hand to</span>
            <select v-model="revealTo" :disabled="!revealTargets.length">
              <option v-for="player in revealTargets" :key="player.key" :value="player.key">
                {{ displayName(player.name) }}{{ player.key === state.turn ? ' · on turn' : '' }}
              </option>
            </select>
          </label>
          <button type="submit" class="tbtn--primary" :disabled="!hand.length || !revealTo">Show hand</button>
          <p>Only they see it. They can mark cards in it, to show you which to discard.</p>
        </form>
        <div v-if="shownTo.length" class="hand-menu__shown">
          <p v-for="key in shownTo" :key="key">
            <span>Shown to {{ nameOfKey(key) }}</span>
            <button type="button" @click="stopShowing(key)">Stop</button>
          </p>
        </div>
      </aside>

      <!-- Hands other players show you, fanned out in the middle of the screen. -->
      <section
        v-for="reveal in revealed" :key="reveal.by" v-draggable-panel class="table-panel reveal-panel"
        :aria-label="`${nameOfKey(reveal.by)}'s hand`" @click.stop @contextmenu.prevent
      >
        <header>
          <h2>{{ nameOfKey(reveal.by) }}'s hand <span>{{ reveal.cards.length }}</span></h2>
          <button type="button" class="table-close" aria-label="Close" title="Close" :disabled="!canPlay" @click="act({ type: 'endReveal', by: reveal.by, to: you })">×</button>
        </header>
        <p class="reveal-panel__hint">Click a card to mark it for {{ nameOfKey(reveal.by) }} · click again to take the mark off</p>
        <div class="reveal-panel__cards">
          <div
            v-for="slot in fanOut(reveal.cards)" :key="slot.card.id" class="reveal-panel__slot"
            :class="{ 'reveal-panel__slot--marked': Boolean(marks[slot.card.id]) }" :style="slot.style"
          >
            <GamesPlayCard
              :card="slot.card" :movable="false" :aria-pressed="Boolean(marks[slot.card.id])"
              :title="marks[slot.card.id] ? 'Marked · click to take the mark off' : 'Click to mark'"
              @click.stop="markRevealed(slot.card)" @contextmenu.prevent.stop
              @mouseenter="hover(slot.card)" @mouseleave="hover(null)"
            />
            <span v-if="marks[slot.card.id]" class="hand-mark">
              {{ marks[slot.card.id] === you ? 'Marked' : nameOfKey(marks[slot.card.id]!) }}
            </span>
          </div>
        </div>
      </section>

      <figure v-if="preview" class="card-preview" :style="previewStyle">
        <img v-if="previewImage" :src="previewImage" :alt="preview.name">
        <figcaption v-else>{{ preview.name }}<p>{{ preview.text || fallbackText || preview.note }}</p></figcaption>
        <UIFoilSheen v-if="previewImage && preview.foil" class="card-preview__sheen" />
      </figure>
    </template>
    <!-- In here, not in app.vue, so it stays under the table's popups. -->
    <ClientOnly>
      <UIChatWindow place="table-chat" pullable @pull="pullChat">
        <template #channel>
          <label v-if="!spectating" class="public-spectators" title="Any player can switch it, for everyone at the table">
            <input type="checkbox" :checked="spectatorsWrite" :disabled="!connected" @change="setSpectatorsWrite"> Spectators may write
          </label>
        </template>
      </UIChatWindow>
      <PlayersCardpoolContextMenu
        :open="Boolean(playerMenu.player)" :title="displayName(playerMenu.player)" :items="playerMenuItems"
        :x="playerMenu.x" :y="playerMenu.y" @select="selectPlayerMenu" @close="playerMenu.player = ''"
      />
    </ClientOnly>
  </main>
</template>

<style lang="scss" scoped>
.commander-table {
  position: fixed;
  inset: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  color: $color-text;
  font-family: $font-family-base;
  background:
    radial-gradient(110% 60% at 50% -10%, rgba($color-primary-dark, 0.28), transparent 60%),
    radial-gradient(80% 40% at 50% 115%, rgba($color-primary, 0.14), transparent 70%),
    rgba(4, 4, 4, 0.72);
  overflow: hidden;
  // Gem pointers: gold to point, blue over what can be clicked, empty where nothing can be.
  // The table's parts read these, and keep the plain cursors wherever they are drawn outside it.
  --cursor-default: url('/cursors/gem-gold.svg') 2 2, default;
  --cursor-pointer: url('/cursors/gem-blue.svg') 2 2, pointer;
  --cursor-disabled: url('/cursors/gem-empty.svg') 2 2, not-allowed;
  cursor: var(--cursor-default);
  // A left-drag here moves cards, selects them or pans: never the browser's text highlight.
  user-select: none;
  -webkit-user-select: none;

  a { cursor: var(--cursor-pointer); }

  input,
  textarea,
  [contenteditable] {
    user-select: text;
    -webkit-user-select: text;
  }
}

// ── Controls ────────────────────────────────────────────────────────────────

:is(.commander-table, .end-step) button:not(.table-card),
.commander-table summary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 24px;
  padding: 3px 9px;
  border: 1px solid rgba($color-accent, 0.34);
  border-radius: $border-radius-md;
  // A lighter, faintly gilt fill with a top highlight, so a button stands off the dark panels.
  background: linear-gradient(180deg, #2c261c, #1a1711);
  box-shadow: inset 0 1px 0 rgba($color-accent-light, 0.1), 0 1px 2px rgba(0, 0, 0, 0.6);
  color: $color-text;
  @include ui-label(0.6rem);
  white-space: nowrap;
  cursor: var(--cursor-pointer, pointer);
  transition: border-color $transition-fast, color $transition-fast, background $transition-fast;

  &:hover:not(:disabled) {
    border-color: $color-accent;
    background: linear-gradient(180deg, #3a3122, #221d15);
    color: $color-accent-light;
  }

  &:disabled {
    opacity: 0.4;
    cursor: var(--cursor-disabled, not-allowed);
  }
}

:is(.commander-table, .end-step) button.tbtn--primary {
  @include button-major(0.64rem, 0.16em);

  // Keeps its red plate: the brown hover above is for the plain buttons.
  &:hover:not(:disabled) { background: linear-gradient(180deg, #7a0b0b, #4a0606); }
}

// The keyboard shortcut after a button's label: lighter and quieter than the label itself.
:is(.commander-table, .end-step) .tkey {
  margin-left: 6px;
  padding-left: 6px;
  border-left: 1px solid rgba($color-accent, 0.22);
  color: $color-text-muted;
  font-weight: $font-weight-normal;
  letter-spacing: 0.04em;
  text-transform: none;
}

:is(.commander-table, .end-step) button.tbtn--danger {
  background: rgba($color-danger, 0.08);
  box-shadow: none;
  border-color: rgba($color-danger, 0.45);
  color: $color-danger;

  .tkey {
    border-left-color: rgba($color-danger, 0.3);
    color: rgba($color-danger, 0.75);
  }

  &:hover:not(:disabled) {
    background: rgba($color-danger, 0.16);
    border-color: $color-danger;
    color: $color-primary-light;
  }
}

.commander-table input,
.commander-table select,
.commander-table textarea {
  min-width: 0;
  padding: 4px 8px;
  border: 1px solid rgba($color-accent, 0.22);
  border-radius: $border-radius-md;
  background: $color-bg-sunken;
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;

  &:focus {
    outline: none;
    border-color: $color-accent;
  }
}

.table-status {
  color: $color-accent-light;
  font-size: $font-size-sm;
}

kbd {
  padding: 0 4px;
  border: 1px solid rgba($color-accent, 0.35);
  background: $color-bg-sunken;
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: 0.68rem;
}

// ── Top bar ─────────────────────────────────────────────────────────────────

// Every row is placed explicitly so the opening-hand overlay can sit on top of
// the board and hand without pushing them aside.
.table-bar {
  grid-area: 1 / 1;
  position: relative;
  z-index: 10;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: $spacing-2 $spacing-4;
  padding: 6px $spacing-4;
  background: linear-gradient(180deg, rgba(14, 12, 10, 0.97), rgba(6, 5, 5, 0.95));

  &::after {
    content: '';
    position: absolute;
    inset: auto 0 0;
    @include rule;
  }

  h1 {
    font-size: 1rem;
    letter-spacing: 0.14em;
  }
}

.table-bar__back {
  color: $color-text-muted;
  @include ui-label(0.66rem);

  &:hover { color: $color-accent; }
}

.table-bar__spectating {
  padding: 2px 8px;
  border: 1px solid rgba($color-secondary, 0.5);
  background: rgba($color-secondary, 0.08);
  color: $color-secondary;
  @include ui-label(0.6rem);
}

.table-bar__eyebrow {
  @include ui-label(0.58rem);
  color: $color-text-muted;
}

// ── Players' life in the top bar ───────────────────────────────────────────

// In the middle of the bar where it has room, otherwise in the bar's flow. In the middle, only
// the portraits count: they stay centred whatever stands beside them, and the ping buttons hang
// off their left side.
.bar-players {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;

  @media (min-width: 1700px) {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    margin: 0;
  }
}

.bar-players__pings {
  display: flex;
  align-items: center;
  gap: 6px;

  @media (min-width: 1700px) {
    position: absolute;
    top: 50%;
    right: calc(100% + 12px);
    transform: translateY(-50%);
  }
}

.bar-players__drop {
  width: 10px;
  height: 14px;
  filter: drop-shadow(0 0 3px rgba(255, 40, 20, 0.45));
}

.bar-players__skull {
  width: 14px;
  height: 14px;
  filter: drop-shadow(0 0 3px rgba(255, 40, 20, 0.45));
}

.commander-table .bar-players button.bar-players__ping {
  box-sizing: border-box;
  height: 26px;
  min-height: 26px;
  line-height: 1;
  white-space: nowrap;
}

// The portraits in a row; the commander damage drops down under the whole row, in the same
// place for every portrait, each commander under its owner's portrait.
.bar-players__icons {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
}

.bar-player--out { opacity: 0.5; }

// The portrait as a button; pointing at it shows its life total over it, large and white.
.commander-table .bar-player button.bar-player__icon {
  position: relative;
  display: grid;
  place-items: center;
  width: 40px;
  min-width: 0;
  height: 40px;
  min-height: 0;
  padding: 0;
  border: 0;
  background: none;
  box-shadow: none;
  transition: transform $transition-fast, filter $transition-fast;

  &:hover:not(:disabled) {
    transform: scale(1.08);
    filter: drop-shadow(0 0 6px rgba($color-accent, 0.55));
  }

  &:active:not(:disabled) { transform: scale(0.95); }

  &:disabled { cursor: var(--cursor-default, default); }
}

.bar-player__life {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: #fff;
  font-family: $font-family-ui;
  font-size: 1.35rem;
  font-weight: $font-weight-bold;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 0 3px #000, 0 0 6px #000, 0 1px 2px #000;
  pointer-events: none;
  opacity: 0;
  transition: opacity $transition-fast;

  .bar-player:is(:hover, :focus-within) & { opacity: 1; }
}

// Pointing at a portrait drops down the commander damage it has taken, hanging from the top
// bar's lower edge (the portrait is as tall as the bar), the life plate over its top. The
// chips keep the portraits' pitch (40px + 6px), each centred under its owner's portrait.
.bar-player__drop {
  position: absolute;
  top: 100%;
  left: 0;
  z-index: 60;
  display: none;

  .bar-player:is(:hover, :focus-within) & { display: block; }

  // Only the commander chips: the total shows on the portrait, and clicks on it change it.
  :deep(.life-tile) {
    padding: 11px 4px 5px;
    border-top-color: transparent;
    border-radius: 0 0 $border-radius-md $border-radius-md;
  }

  :deep(.life-tile__life) { display: none; }

  // As specific as the row tile's own rule for its chip list, which it replaces here.
  :deep(.life-tile.life-tile--row .life-tile__cmd) {
    gap: 16px;
    padding: 0;
    border: 0;
  }
}

.table-bar__tools {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  margin-left: auto;

  // The wrapped controls (cheer, controls, settings) would otherwise sit on a text
  // baseline inside their block wrappers and drift off the bare buttons' line.
  > .emote-spot {
    display: flex;
    align-items: center;
  }

  // One height for every control in the bar, whatever icon or count it carries.
  // Only the bar's own controls: popups opened from it keep their own sizes.
  > button,
  > .emote-spot > button {
    box-sizing: border-box;
    height: 26px;
    min-height: 26px;
    line-height: 1;
  }
}

// Every popup at the table closes with the same plain ×, as the chat window does: no frame
// or fill until the pointer is on it.
.commander-table header button.table-close:not(.table-card) {
  flex: none;
  width: 26px;
  height: 26px;
  min-height: 26px;
  padding: 0;
  border: 1px solid transparent;
  background: none;
  box-shadow: none;
  color: $color-text-muted;
  font-family: $font-family-base;
  font-size: 1.2rem;
  font-weight: $font-weight-normal;
  letter-spacing: 0;
  line-height: 1;
  cursor: var(--cursor-pointer, pointer);

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: rgba($color-accent, 0.45);
    background: none;
    color: $color-accent-light;
  }
}

// Popups that move by their title bar.
[data-draggable-panel] > header {
  cursor: move;
  user-select: none;
}

// Floating popups and panels: frosted glass with a faint neutral edge, no gold frame.
@mixin table-glass {
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: linear-gradient(180deg, rgba(18, 16, 14, 0.8), rgba(9, 8, 7, 0.84));
  box-shadow: $shadow-lg;
  backdrop-filter: blur(14px) saturate(1.15);
  -webkit-backdrop-filter: blur(14px) saturate(1.15);
}

// Opens the shared stack popup; the count glows while spells are waiting on it.
.commander-table button.stack-toggle {
  gap: 6px;

  span {
    min-width: 1.4em;
    padding: 0 4px;
    border-radius: 999px;
    background: rgba($color-accent, 0.12);
    color: $color-text-muted;
    text-align: center;
  }

  &.stack-toggle--busy span {
    background: $color-primary;
    color: $color-text;
    box-shadow: 0 0 8px rgba($color-primary-light, 0.7);
  }

  &.stack-toggle--open {
    border-color: $color-accent;
    color: $color-accent-light;
  }
}

// ── Sidebar: settings and controls ───────────────────────────────────────────

.commander-table button.side-toggle {
  span { font-size: 0.9rem; line-height: 1; }

  &.side-toggle--on {
    border-color: $color-accent;
    color: $color-accent-light;
  }
}

// Under the top bar, over everything on the board: a faint shade that takes the press which
// closes the drawer.
.side-scrim {
  grid-area: 2 / 1 / 4 / 2;
  position: relative;
  z-index: 58;
  background: rgba(0, 0, 0, 0.22);
}

.table-side {
  grid-area: 2 / 1 / 4 / 2;
  justify-self: end;
  position: relative;
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: min(420px, calc(100vw - 24px));
  min-height: 0;
  @include table-glass;
  border-width: 0 0 0 1px;
  border-left-color: rgba($color-accent, 0.22);
  background: linear-gradient(180deg, rgba(16, 14, 12, 0.94), rgba(8, 7, 6, 0.96));
}

.side-enter-active,
.side-leave-active { transition: transform 0.22s ease, opacity 0.22s ease; }

.side-enter-from,
.side-leave-to {
  transform: translateX(40px);
  opacity: 0;
}

.table-side__head {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  padding: $spacing-2 $spacing-3 0 $spacing-4;
  border-bottom: 1px solid rgba($color-accent, 0.16);
}

.table-side__tabs {
  flex: 1;
  display: flex;
  gap: $spacing-4;
}

// Tabs read as headings, underlined in gold when chosen, rather than as more buttons.
:is(.commander-table, .end-step) .table-side__tabs button:not(.table-card) {
  min-height: 34px;
  margin-bottom: -1px;
  padding: 0 2px;
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  background: none;
  box-shadow: none;
  color: $color-text-muted;
  @include ui-label(0.68rem);

  span { font-size: 0.95rem; line-height: 1; }

  &:hover:not(:disabled) {
    border-color: transparent;
    background: none;
    color: $color-text;
  }

  &.table-side__tab--on,
  &.table-side__tab--on:hover:not(:disabled) {
    border-bottom-color: $color-accent;
    color: $color-accent-light;
  }
}

.table-side__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: $spacing-3 $spacing-4 $spacing-4;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

// Each topic a block of rows: the keys in a fixed column on the left, what they do beside them.
.table-controls {
  display: grid;
  gap: $spacing-4;

  kbd {
    display: inline-flex;
    align-items: center;
    min-width: 1.7em;
    height: 1.7em;
    justify-content: center;
    padding: 0 6px;
    border: 1px solid rgba($color-accent, 0.4);
    border-bottom-width: 2px;
    border-radius: 4px;
    background: linear-gradient(180deg, #2a241b, #17140f);
    color: $color-accent-light;
    font-family: $font-family-ui;
    font-size: 0.72rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    white-space: nowrap;
  }

  // Mouse actions: a cool blue chip, so they tell apart from keys at a glance.
  kbd.table-controls__mouse {
    border-color: rgba($color-info, 0.45);
    border-radius: 999px;
    background: rgba($color-info, 0.1);
    color: $color-info;
    font-weight: $font-weight-normal;
  }
}

.table-controls__legend {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: $color-text-muted;
  font-size: $font-size-sm;

  kbd + kbd,
  kbd.table-controls__mouse { margin-left: $spacing-2; }
}

.table-controls__group {
  display: grid;
  gap: $spacing-2;

  h3 {
    margin: 0;
    padding-bottom: 4px;
    border-bottom: 1px solid rgba($color-accent, 0.14);
    color: $color-accent;
    @include ui-label(0.64rem);
  }

  dl {
    display: grid;
    gap: 2px;
    margin: 0;
  }
}

.table-controls__row {
  display: grid;
  grid-template-columns: 8.5rem minmax(0, 1fr);
  align-items: baseline;
  gap: $spacing-3;
  padding: 5px 6px;
  border-radius: $border-radius-md;

  &:hover { background: rgba($color-accent, 0.06); }

  dt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }

  dd {
    margin: 0;
    color: $color-text;
    font-size: $font-size-sm;
    line-height: 1.4;
  }
}

.table-controls__combo {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.table-controls__plus,
.table-controls__or {
  color: $color-text-muted;
  font-size: 0.68rem;
}

// Rolls and seat changes, shown to everyone for a few seconds.
.table-toasts {
  position: fixed;
  z-index: 45;
  top: 58px;
  left: 50%;
  display: grid;
  justify-items: center;
  gap: 6px;
  margin: 0;
  padding: 0;
  transform: translateX(-50%);
  list-style: none;
  pointer-events: none;
}

.table-toast {
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: min(36rem, calc(100vw - 2rem));
  padding: 8px 16px;
  border: 1px solid rgba($color-accent, 0.45);
  background: rgba(10, 9, 8, 0.82);
  box-shadow: 0 12px 30px -8px rgba(0, 0, 0, 0.9), 0 0 24px -8px rgba($color-accent, 0.5);
  backdrop-filter: blur(10px);
  color: $color-text;
  font-size: $font-size-sm;

  strong { color: $color-accent-light; font-weight: $font-weight-semibold; }
}

.table-toast__die {
  color: $color-accent;
  text-shadow: 0 0 8px rgba($color-accent, 0.8);
}

// A new turn, in the middle of the screen. Clicks pass straight through to the table.
.turn-banner {
  position: fixed;
  z-index: 46;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
}

.turn-banner__plate {
  display: grid;
  justify-items: center;
  gap: 6px;
  min-width: min(28rem, calc(100vw - 2rem));
  max-width: calc(100vw - 2rem);
  padding: 22px 48px 24px;
  // In the colour of the player on turn (--turn-color), gold without one.
  border-block: 1px solid color-mix(in srgb, var(--turn-color, #{$color-accent}) 55%, transparent);
  background:
    radial-gradient(ellipse at center, color-mix(in srgb, var(--turn-color, #{$color-accent}) 12%, transparent), transparent 70%),
    radial-gradient(ellipse at center, rgba(18, 15, 12, 0.94), rgba(6, 5, 4, 0.88));
  box-shadow: 0 20px 60px -12px rgba(0, 0, 0, 0.95), 0 0 40px -12px color-mix(in srgb, var(--turn-color, #{$color-accent}) 45%, transparent);
  backdrop-filter: blur(10px);
  text-align: center;

  small {
    color: $color-text-muted;
    @include ui-label(0.7rem);
  }

  strong {
    overflow: hidden;
    max-width: 100%;
    color: color-mix(in srgb, var(--turn-color, #{$color-accent}) 80%, #fff);
    font-family: $font-family-ui;
    font-size: clamp(1.6rem, 3vw, 2.6rem);
    font-weight: $font-weight-bold;
    letter-spacing: 0.14em;
    text-overflow: ellipsis;
    text-shadow: 0 0 18px color-mix(in srgb, var(--turn-color, #{$color-accent}) 55%, transparent);
    text-transform: uppercase;
    white-space: nowrap;
  }
}

// Your own turn: a brighter edge and glow.
.turn-banner--yours .turn-banner__plate {
  border-color: var(--turn-color, #{$color-accent});
  box-shadow: 0 20px 60px -12px rgba(0, 0, 0, 0.95), 0 0 70px -10px color-mix(in srgb, var(--turn-color, #{$color-accent}) 80%, transparent);
}

// The banner's second: a wash of the colour of the player on turn (10%) over the whole screen,
// under the banner; clicks pass through.
.turn-wash {
  position: fixed;
  z-index: 45;
  inset: 0;
  pointer-events: none;

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--turn-color);
    opacity: 0;
    animation: turn-wash 1s ease-in-out forwards;
  }
}

// Your own turn: a flame in your colour runs once round the edge of the screen, as it does round
// your seat.
.turn-wash--yours::before {
  content: '';
  position: absolute;
  inset: 0;
  padding: 4px;
  background: conic-gradient(
    from var(--turn-flame-angle),
    transparent 0deg,
    transparent 160deg,
    color-mix(in srgb, var(--turn-color) 35%, transparent) 230deg,
    color-mix(in srgb, var(--turn-color) 80%, transparent) 290deg,
    var(--turn-color) 330deg,
    color-mix(in srgb, var(--turn-color) 55%, #fff) 352deg,
    transparent 360deg
  );
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
  filter: drop-shadow(0 0 6px var(--turn-color));
  animation: turn-flame 2s linear forwards;
}

@property --turn-flame-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes turn-wash {
  0% { opacity: 0; }
  20%, 70% { opacity: 0.1; }
  100% { opacity: 0; }
}

@keyframes turn-flame {
  0% { --turn-flame-angle: 0deg; opacity: 0; }
  8% { opacity: 1; }
  85% { opacity: 1; }
  100% { --turn-flame-angle: 360deg; opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .turn-wash--yours::before { display: none; }
}

// The end-step question takes the whole screen: everyone sees it, and the table waits behind it.
// Teleported to the body, so it covers the chat and the floating panels too.
.end-step {
  position: fixed;
  z-index: 1500;
  inset: 0;
  display: grid;
  place-items: center;
  padding: $spacing-6 $spacing-4;
  background:
    radial-gradient(80% 60% at 50% 50%, rgba(60, 14, 10, 0.55), transparent 75%),
    rgba(4, 3, 3, 0.88);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  color: $color-text;
  font-family: $font-family-base;
  text-align: center;
  cursor: url('/cursors/gem-gold.svg') 2 2, default;
  --cursor-pointer: url('/cursors/gem-blue.svg') 2 2, pointer;
  --cursor-disabled: url('/cursors/gem-empty.svg') 2 2, not-allowed;
  animation: end-step-flash 0.5s ease-in-out 3 alternate;

  // A red frame along the screen edges.
  &::before {
    content: '';
    position: absolute;
    inset: 0;
    border-block: 3px solid $color-primary-light;
    pointer-events: none;
  }
}

.end-step__plate {
  display: grid;
  justify-items: center;
  gap: $spacing-6;
  width: min(60rem, 100%);
}

.end-step__who {
  margin: 0;
  @include ui-label(clamp(0.9rem, 1.6vw, 1.2rem));
  color: $color-text;
}

.end-step__ask {
  margin: 0;
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: clamp(1.8rem, 5vw, 3.6rem);
  font-weight: $font-weight-bold;
  line-height: 1.2;
  text-shadow: 0 0 24px rgba($color-accent, 0.35);

  strong {
    color: $color-primary-light;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
}

.end-step__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: $spacing-4;
  margin-top: $spacing-2;

  // Weighs as much as the shared table button rules and comes later, so these sizes win.
  .end-step & button {
    min-height: 44px;
    padding: 8px 28px;
    font-size: 0.85rem;
  }
}

// What is left of the time to answer, along the bottom of the screen.
.end-step__time {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 6px;
  background: $color-accent;
  transform-origin: left;
  animation: end-step-time linear forwards;
}

@keyframes end-step-flash {
  from { box-shadow: inset 0 0 40px -10px rgba($color-primary-light, 0.4); }
  to { box-shadow: inset 0 0 160px 0 rgba($color-primary-light, 0.75); }
}

@keyframes end-step-time {
  to { transform: scaleX(0); }
}

@media (prefers-reduced-motion: reduce) {
  .end-step { animation: none; }
}

.end-step-enter-active,
.end-step-leave-active { transition: opacity 0.25s ease; }

.end-step-enter-from,
.end-step-leave-to { opacity: 0; }

.turn-banner-enter-active,
.turn-banner-leave-active { transition: opacity 0.3s ease, transform 0.3s ease; }

.turn-banner-enter-from,
.turn-banner-leave-to {
  opacity: 0;
  transform: scale(0.96);
}

@media (prefers-reduced-motion: reduce) {
  .turn-banner-enter-from,
  .turn-banner-leave-to { transform: none; }
}

.toast-enter-active,
.toast-leave-active { transition: opacity 0.3s ease, transform 0.3s ease; }

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

.table-loading {
  grid-area: 2 / 1;
  display: grid;
  place-items: center;
  padding: $spacing-4;
  color: $color-text-muted;
  text-align: center;
}

.table-recorded {
  display: grid;
  justify-items: center;
  gap: $spacing-3;
  width: min(100%, 30rem);
  padding: $spacing-6;
  background: rgba(10, 9, 8, 0.7);
  border: 1px solid rgba($color-accent, 0.35);
  box-shadow: 0 2rem 5rem rgba(0, 0, 0, 0.7), inset 0 0 0 4px rgba(10, 9, 8, 0.6), inset 0 0 0 5px rgba($color-accent, 0.12);

  h2 {
    color: $color-text;
    font-size: $font-size-xl;
    letter-spacing: 0.12em;
  }
}

.table-recorded__eyebrow {
  @include ui-label(0.62rem);
  color: $color-text-muted;
  letter-spacing: 0.18em;
}

.table-recorded__id {
  font-size: $font-size-sm;

  strong { color: $color-accent-light; }
}

.table-recorded__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: $spacing-3;
  margin-top: $spacing-2;
}

.table-recorded__primary,
.table-recorded__secondary {
  display: inline-grid;
  place-items: center;
  min-width: 12rem;
  min-height: 44px;
  padding: 0 $spacing-4;
  text-decoration: none;
}

.table-recorded__primary { @include button-major(0.74rem, 0.16em); }
.table-recorded__secondary { @include button-minor(0.7rem); }

// ── Board: the table under the top bar; the HUD floats over its foot ─────────

.table-board {
  grid-area: 2 / 1 / 4 / 2;
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-height: 0;
}

.board-viewport {
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  touch-action: none;

  &--panning { cursor: grabbing; }

  // Drawing an area: a crosshair over your own battlefield.
  &--drawing :deep(.seat--self .seat__field) { cursor: crosshair; }

  // The pencil and its eraser work on every battlefield, also where a card or an area's label
  // lies: those let the pointer through meanwhile. The eraser's ring is as wide as its reach.
  &--pen :deep(.seat__field) { cursor: crosshair; }
  &--eraser :deep(.seat__field) { cursor: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='22' height='22'><circle cx='11' cy='11' r='9' fill='rgba(255,255,255,0.2)' stroke='black' stroke-width='2.4'/><circle cx='11' cy='11' r='9' fill='none' stroke='white' stroke-width='1.2'/></svg>") 11 11, cell; }
  &--pen :deep(.seat__area *),
  &--eraser :deep(.seat__area *) { pointer-events: none !important; }

  // A: choosing the player to attack.
  &--aiming,
  &--aiming :deep(*) { cursor: crosshair !important; }
}

// Everything the camera moves: the table, and the strips above and below it where opponents
// hold their hands. A fixed size in table pixels (set from the script).
.table-world {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: border-box;
  transform-origin: 0 0;
}

// Over everything else on the table, the seats' washes and name plates included (540, 560), but
// under the highlight drop zone (600): a log or chat locked onto it lies here. Lets the pointer through.
.board-log-layer {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 590;
  width: 0;
  height: 0;
  pointer-events: none;
}

// The table itself. A dark wooden rim around the seats shows where it ends.
.seat-grid {
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--seam);
  border: 1px solid rgba($color-accent, 0.22);
  border-radius: 14px;
  background:
    radial-gradient(120% 90% at 50% 50%, rgba(#3a2a1c, 0.55), transparent 75%),
    linear-gradient(180deg, #1b140f, #100c09);
  box-shadow:
    inset 0 0 0 4px rgba(0, 0, 0, 0.45),
    inset 0 0 40px rgba(0, 0, 0, 0.7),
    0 24px 60px -12px rgba(0, 0, 0, 0.85);
}

// The middle of the table while a dragged card is near it: dropped here, it goes to your highlight
// zone. Square-cornered; in table pixels like the seats; over them and their name plates (560).
.highlight-drop {
  position: absolute;
  z-index: 600;
  top: 50%;
  left: 50%;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 8px;
  width: 370px;
  height: 194px;
  border: 3px dashed rgba($color-accent-light, 0.55);
  background: radial-gradient(ellipse at 50% 50%, rgba(28, 22, 12, 0.88), rgba(8, 7, 6, 0.8));
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.7), 0 0 34px -4px rgba($color-accent, 0.35), 0 18px 40px -12px rgba(0, 0, 0, 0.9);
  color: $color-accent-light;
  text-align: center;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  // --zone-scale (from the script) undoes part of the camera's zoom.
  transform: translate(-50%, -50%) scale(calc(var(--zone-scale, 1) * 0.9));
  transition: opacity $transition-base, transform $transition-base, border-color $transition-fast, box-shadow $transition-fast, visibility 0s linear 0.3s;

  // The drag passes over the zone itself, never its text.
  > * { pointer-events: none; }

  strong { @include ui-label(1.45rem); letter-spacing: 0.22em; }
  small { color: $color-text-muted; @include ui-label(0.9rem); }

  &--open {
    opacity: 0.8;
    visibility: visible;
    pointer-events: auto;
    transform: translate(-50%, -50%) scale(var(--zone-scale, 1));
    transition-delay: 0s;
  }

  &--open.highlight-drop--over {
    opacity: 1;
    border-style: solid;
    border-color: $color-accent-light;
    background: radial-gradient(ellipse at 50% 50%, rgba(64, 48, 18, 0.92), rgba(14, 11, 7, 0.88));
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.7), 0 0 60px 4px rgba($color-accent, 0.6), 0 18px 40px -12px rgba(0, 0, 0, 0.9);
    transform: translate(-50%, -50%) scale(calc(var(--zone-scale, 1) * 1.08));

    small { color: $color-text; }
  }

  @media (prefers-reduced-motion: reduce) { transition: none; }
}

// Every seat has the same size; a row with fewer seats than the widest keeps them in its middle.
.seat-row {
  flex: none;
  display: flex;
  justify-content: center;
  gap: var(--seam);
}

// A's aim, waiting for the click: centred at the top of the board.
.attack-hint {
  position: absolute;
  z-index: 13;
  top: 10px;
  left: 50%;
  margin: 0;
  padding: 5px 11px;
  border: 1px solid rgba(#ff9440, 0.6);
  border-radius: $border-radius-md;
  background: rgba(8, 7, 6, 0.92);
  color: #ffd9ae;
  @include ui-label(0.65rem);
  white-space: nowrap;
  transform: translateX(-50%);
  pointer-events: none;

  kbd {
    margin-left: 7px;
    padding: 0 0 0 7px;
    border: 0;
    border-left: 1px solid rgba(#ff9440, 0.3);
    background: none;
    color: $color-text-muted;
    font: inherit;
    font-weight: $font-weight-normal;
    letter-spacing: 0.04em;
    text-transform: none;
  }
}

// + 100% − and the anchor: the zoom, 100% being the whole table on screen; the percentage fits
// the table again, the anchor centres it with every portrait on screen. A column floating at the
// board's top left, over the table's outer margin.
.zoom-tools {
  position: absolute;
  z-index: 12;
  top: 8px;
  left: 8px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.8));
  transition: opacity 0.15s ease-out;

  // Resting with the HUD: fades slowly, comes back at once, and lets the pointer through
  // meanwhile, so a tap there only wakes it.
  &--idle {
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.8s ease-in;
  }

  .commander-table & > button {
    min-width: 46px;
    min-height: 30px;
    padding: 2px 6px;
    letter-spacing: 0;
    font-variant-numeric: tabular-nums;
    background: linear-gradient(180deg, rgba(22, 19, 16, 0.95), rgba(8, 7, 6, 0.96));

    & + button { margin-top: -1px; }
  }

  .commander-table & > button.zoom-tools__fit {
    font-size: 0.7rem;
    color: $color-text-muted;
  }

  .commander-table & > button.zoom-tools__fit--off {
    color: $color-accent-light;
    border-color: rgba($color-accent, 0.6);
  }

  .commander-table & > button.zoom-tools__anchor {
    display: grid;
    place-items: center;
    margin-top: 6px;
    color: $color-accent-light;
  }

  .commander-table & > button.zoom-tools__anchor--on {
    color: $color-text-muted;
  }
}

// A popup floating over the board's right edge, so the seats keep the full width while it is closed.
.stack-rail {
  --card-w: clamp(64px, min(7vw, 11vh), 112px);
  position: absolute;
  z-index: 20;
  top: 12px;
  right: 12px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: calc(var(--card-w) + 28px);
  min-height: 0;
  max-height: calc(var(--card-w) * 6);
  padding: 6px 10px;
  @include table-glass;

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
  }

  header button:not(.table-card) {
    min-height: 22px;
    padding: 0 6px;
  }

  h2 {
    display: flex;
    gap: 6px;
    color: $color-accent;
    @include ui-label(0.62rem);

    span { color: $color-text-muted; }
  }
}

.stack-rail__cards {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 1;
  min-height: 0;
  padding-bottom: 6px;
  overflow: hidden auto;
  scrollbar-width: none;

  // Each spell covers all but the title line of the one beneath it.
  > .table-card + .table-card { margin-top: calc(var(--card-w) * -1.12); }

  > .table-card:is(:hover, :focus-visible) { z-index: 5; }
}

// A card picked up from the stack leaves a faint ghost until it lands or the drag is cancelled.
.stack-rail__cards > .table-card--dragging { opacity: 0.35; }

.stack-rail__empty {
  display: grid;
  place-items: center;
  width: var(--card-w);
  height: calc(var(--card-w) * 1.397);
  padding: 6px;
  border: 1px dashed rgba($color-accent, 0.25);
  color: $color-text-muted;
  @include ui-label(0.55rem);
  text-align: center;
}

.stack-rail__hint {
  color: $color-text-muted;
  font-size: 0.6rem;
  text-align: center;
}

.stack-rail__add input {
  width: 100%;
  min-width: 0;
  padding: 3px 5px;
  font-size: 0.65rem;
}

// ── Hand: a fan of cards with the controls beneath it ───────────────────────

// Three columns. Your name and life fill the left one down to the foot of the screen, beside
// the hand controls rather than above them, so they never stand up over the battlefield. The
// fan in the middle with the hand controls beneath it, Pass turn and the scry zone on the right;
// each keeps its place however many cards you hold.
// The hand controls never wrap: the middle column is never narrower than they are, and the
// side columns give way instead.
.hand-dock {
  --card-w: clamp(66px, min(6.4vw, 10vh), 118px);
  z-index: 8;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(max-content, 2fr) minmax(0, 1fr);
  grid-template-areas: 'self fan pass' 'self bar look';
  align-items: center;
  column-gap: $spacing-4;
  // A HUD over the foot of the board: the table is fitted above it, so it only covers cards
  // once you zoom in or drag the table under it. Only the cards and controls catch the
  // pointer, so the table between them stays usable.
  grid-area: 2 / 1 / 4 / 2;
  position: absolute;
  inset: auto 0 0;
  padding: 0 $spacing-4 5px;
  pointer-events: none;

  > :not(.hand-fan) { pointer-events: auto; }

  // A dark floor under the controls, so they stay readable over a zoomed table.
  &::before {
    content: '';
    position: absolute;
    inset: 35% 0 0;
    z-index: -1;
    background: linear-gradient(0deg, rgba(4, 4, 4, 0.88), rgba(4, 4, 4, 0.6) 55%, transparent);
    pointer-events: none;
  }

  // Resting (no input for a while): only the hand stays, the rest fades slowly and comes back
  // at once. Faded parts let the pointer through, so a tap there only wakes the HUD.
  &--idle {
    > :not(.hand-fan), &::before {
      opacity: 0;
      transition: opacity 0.8s ease-in;
    }

    > :not(.hand-fan) { pointer-events: none; }

    // The hand sinks into the room the controls under it leave: the bar and the dock's foot.
    > .hand-fan {
      transform: translateY(var(--hud-sink, 0px));
      transition: transform 0.8s ease-in;
    }
  }

  // Three seconds later the hand fades as well; a tap where it was only wakes the HUD.
  &--asleep > .hand-fan {
    opacity: 0;
    transition: transform 0.8s ease-in, opacity 0.8s ease-in;

    :deep(*) { pointer-events: none; }
  }

  // Narrower screens: the scry zone moves under Pass turn, and the hand controls run beneath
  // fan and scry zone both. Your life keeps the left column to itself, only as wide as it is.
  @media (max-width: 1699px) {
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-rows: 1fr auto auto;
    grid-template-areas: 'self fan pass' 'self fan look' 'self bar bar';
  }
}

// ── Your life, left of the hand ─────────────────────────────────────────────

// Two blocks side by side in the bottom-left corner: who you are, then a large life tile.
.self-panel {
  grid-area: self;
  justify-self: start;
  align-self: end;
  position: relative;
  width: 46px;
  height: 46px;
  margin-bottom: 4px;
}

// ── The turn: at the board's right edge ─────────────────────────────────────

// Halfway down the board's right edge, over the table's outer margin: whose turn, the turn
// timer, Pass turn, and under them how long the turn has run. Only Pass turn is a box; the
// rest is plain text set flush right, shadowed so it reads over the table. Resting with the
// Pass turn shows only on your turn.
.turn-dock {
  position: absolute;
  z-index: 12;
  top: 50%;
  right: 12px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  width: 9.5rem;
  transform: translateY(-50%);
  text-align: right;
  // It lies over the table's edge (a library, say): only its buttons take the pointer.
  pointer-events: none;

  button { pointer-events: auto; }
}

.turn-dock__panel {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  width: 100%;

}

// Pass turn, folded to nothing (its gap too) while it is not your turn. The row's height runs
// from 0fr to 1fr, so the name above and the running time below slide together or apart.
.turn-dock__pass {
  display: grid;
  grid-template-rows: 0fr;
  width: 100%;
  margin-top: -10px;
  opacity: 0;
  transition: grid-template-rows 0.45s ease, margin-top 0.45s ease, opacity 0.3s ease;

  > div { min-height: 0; overflow: hidden; }

  .pass-turn { width: 100%; }

  &--shown {
    grid-template-rows: 1fr;
    margin-top: 0;
    opacity: 1;

    // Once open, its glow may spill out; it is clipped again the moment it starts to fold.
    > div {
      overflow: visible;
      transition: overflow 0s linear 0.45s;
      transition-behavior: allow-discrete;
    }
  }

  @media (prefers-reduced-motion: reduce) { transition: none; }
}

.turn-dock__who,
.turn-dock__running {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  margin: 0;
  text-shadow: 0 0 6px #000, 0 1px 3px #000;

  strong {
    font-family: $font-family-ui;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.04em;
    line-height: 1.1;
    overflow-wrap: anywhere;
  }
}

.turn-dock__who strong {
  font-size: 1.35rem;
  color: $color-accent-light;
}

// A hairline above the running time ties it to the panel over it.
.turn-dock__running {
  padding-top: 8px;
  border-top: 1px solid rgba($color-accent, 0.22);
  width: 100%;

  strong {
    font-size: 1.5rem;
    font-weight: $font-weight-bold;
    font-variant-numeric: tabular-nums;
    color: $color-text;
  }
}

.turn-dock__eyebrow {
  @include ui-label(0.6rem);
  color: $color-text-muted;
}

.turn-dock__yours {
  margin-top: 4px;
  color: $color-accent;
  @include ui-label(0.6rem);
}

.commander-table button.pass-turn {
  flex-direction: column;
  gap: 3px;
  min-width: 8.5rem;
  min-height: 76px;
  padding: 10px 18px;
  border: 1px solid rgba($color-accent, 0.3);
  background: linear-gradient(180deg, #17140f, #0b0a08);
  color: $color-text-muted;

  .pass-turn__label {
    font-family: $font-family-ui;
    font-size: 0.95rem;
    font-weight: $font-weight-bold;
    letter-spacing: 0.16em;
  }

  small {
    font-family: $font-family-base;
    font-size: 0.68rem;
    letter-spacing: 0;
    text-transform: none;
    opacity: 0.85;
  }

  &:disabled { opacity: 0.55; }

  // Your turn: the red plate burns like the "Play a game" button, a smouldering glow
  // and a tongue of fire running round the border.
  &.pass-turn--active {
    @include button-major(0.95rem, 0.16em);
    position: relative;
    min-height: calc(var(--card-w) * 0.9);
    padding: 10px 18px;
    border-color: rgba($color-primary-light, 0.55);
    color: $color-accent-light;
    animation: pass-smoulder 2.4s ease-in-out infinite;
    // A layer of its own: the fire repaints every frame, the table around it should not.
    will-change: transform;

    &::before {
      content: '';
      position: absolute;
      inset: -1px;
      z-index: 2;
      padding: 1px;
      background: conic-gradient(
        from var(--pass-flame-angle),
        transparent 0deg,
        transparent 160deg,
        rgba($color-primary-dark, 0.6) 230deg,
        rgba($color-primary, 0.9) 290deg,
        $color-primary-light 330deg,
        #f48034 352deg,
        transparent 360deg
      );
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
      animation: pass-flame 2.6s linear infinite;
      pointer-events: none;
    }

    .pass-turn__label,
    small {
      position: relative;
      z-index: 1;
      text-shadow: 0 0 6px rgba(0, 0, 0, 0.8);
    }

    small { color: inherit; }

    // Like the other red buttons, brighter (the plate is restated over the table's brown
    // hover), with the hot orange edge of "Play a game".
    &:hover:not(:disabled),
    &:focus-visible {
      border-color: #f48034;
      background: linear-gradient(180deg, #7a0b0b, #4a0606);
      color: $color-text;
    }
  }
}

@property --pass-flame-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes pass-flame {
  to { --pass-flame-angle: 360deg; }
}

@keyframes pass-smoulder {
  0%, 100% {
    box-shadow: inset 0 0 6px rgba($color-primary-light, 0.25), 0 0 8px rgba($color-primary, 0.35), 0 8px 18px -8px rgba(0, 0, 0, 0.9);
  }
  30% {
    box-shadow: inset 0 0 12px rgba($color-primary-light, 0.45), 0 0 20px rgba($color-primary-light, 0.5), 0 8px 18px -8px rgba(0, 0, 0, 0.9);
  }
  45% {
    box-shadow: inset 0 0 8px rgba($color-primary-light, 0.3), 0 0 10px rgba($color-primary, 0.4), 0 8px 18px -8px rgba(0, 0, 0, 0.9);
  }
  70% {
    box-shadow: inset 0 0 14px rgba(#f48034, 0.35), 0 0 22px rgba($color-primary-light, 0.55), 0 8px 18px -8px rgba(0, 0, 0, 0.9);
  }
}

// Past the turn timer: the forge flares, the glow pulses harder and the fire runs faster.
.commander-table button.pass-turn.pass-turn--active.pass-turn--overtime {
  animation: pass-overtime 1.4s ease-in-out infinite;

  &::before { animation-duration: 1.3s; }
}

@keyframes pass-overtime {
  0%, 100% { box-shadow: 0 0 14px -2px rgba(#e5533d, 0.5), 0 8px 18px -8px rgba(0, 0, 0, 0.9); }
  50% { box-shadow: 0 0 30px 4px rgba(#e5533d, 0.8), 0 8px 18px -8px rgba(0, 0, 0, 0.9); }
}

@media (prefers-reduced-motion: reduce) {
  .commander-table button.pass-turn.pass-turn--active,
  .commander-table button.pass-turn.pass-turn--active::before { animation: none; }
}

// ── Emotes ──────────────────────────────────────────────────────────────────

// Where the emote button sits; the tray opens from it.
.emote-spot {
  position: relative;
}

// The devil in the HUD's corner, the quick reactions fanned around it.
.emote-spot--self {
  position: absolute;
  left: 0;
  bottom: 0;
  z-index: 2;

  .commander-table & > button.emote-spot__toggle {
    width: 48px;
    height: 48px;
  }
}

.commander-table button.emote-spot__toggle {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: none;
  box-shadow: none;
  line-height: 0;
  transition: transform $transition-base, filter $transition-base;

  svg {
    width: 100%;
    height: 100%;
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
  }

  &:hover:not(:disabled), &--open {
    transform: scale(1.15) rotate(-6deg);
    background: none;
    filter: drop-shadow(0 0 5px rgba($color-danger, 0.6));
  }

  &:disabled {
    opacity: 0.45;
  }
}

.emote-spot__tray {
  position: absolute;
  z-index: 40;
}

// Over the devil, opening upwards and to the right of it.
.emote-spot--self .emote-spot__tray {
  bottom: calc(100% + 8px);
  left: 0;
}

// Under the top bar's button, opening downwards.
.emote-spot--bar .emote-spot__tray {
  top: calc(100% + 8px);
  right: 0;
}

// Floats just above the hand while cards are selected.
.selection-bar {
  position: absolute;
  z-index: 12;
  bottom: calc(100% + 6px);
  left: 50%;
  display: flex;
  align-items: center;
  gap: 5px;
  max-width: calc(100vw - 2rem);
  padding: 6px 10px;
  overflow-x: auto;
  transform: translateX(-50%);
  border: 1px solid rgba($color-accent, 0.5);
  background: rgba(10, 9, 8, 0.86);
  box-shadow: 0 14px 30px -10px rgba(0, 0, 0, 0.95), 0 0 22px -8px rgba($color-accent, 0.6);
  backdrop-filter: blur(10px);
  scrollbar-width: none;

  strong {
    margin-right: 4px;
    color: $color-accent-light;
    @include ui-label(0.64rem);
    white-space: nowrap;
  }
}

// Under the selected cards: placed by the page, in the viewport.
.selection-bar--placed {
  position: fixed;
  bottom: auto;
  transform: none;
}

.selection-bar__rule {
  flex: none;
  width: 1px;
  height: 18px;
  background: rgba($color-accent, 0.25);
}

// Floats above the hand while someone is looking at it.
.shown-bar strong { color: $color-text-muted; }

.shown-bar__who {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: $color-accent-light;
  @include ui-label(0.62rem);
  white-space: nowrap;

  .commander-table & button {
    min-height: 20px;
    padding: 0 6px;
  }
}

.marquee {
  position: fixed;
  z-index: 25;
  border: 1px solid $color-accent-light;
  background: rgba($color-accent, 0.1);
  box-shadow: 0 0 12px rgba($color-accent, 0.35), inset 0 0 18px rgba($color-accent, 0.12);
  pointer-events: none;

  &--node { border-style: dashed; }
}

.hand-fan {
  grid-area: fan;
  min-width: 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  height: calc(var(--card-w) * 1.52 + 10px);
  padding: 10px 0 calc(var(--card-w) * 0.06);
  // The fan's box lies partly over your battlefield: only its cards take the pointer.
  pointer-events: none;
  // The fan squeezes to its column, so its cards never widen the column: only the hand controls do.
  contain: inline-size;
  // Back up quickly when the HUD wakes (it sinks while the HUD rests, above).
  transition: transform 0.15s ease-out;
}

.hand-fan__cards {
  position: relative;
  display: flex;
  align-items: flex-end;
  transform-origin: 50% 100%;
  transition: transform 120ms ease-out;

  // Resized with the wheel: grows up from its foot, over your battlefield. The scale makes
  // the fan a layer of its own, so a raised card stays in front of the selection bar only
  // when the whole fan comes forward while you point at it.
  &--scaled {
    transform: scale(var(--hand-scale, 1));

    &:is(:hover, :focus-within) { z-index: 40; }
  }
}

.hand-fan__slot {
  position: relative;
  // Its usual overlap, or more when the hand would otherwise not fit (--fit-overlap).
  margin-inline: calc(var(--card-w) * max(var(--overlap), var(--fit-overlap, 0)) * -0.5);
  transform: translateY(calc(var(--card-w) * var(--drop))) rotate(var(--angle));
  transform-origin: 50% 110%;
  pointer-events: auto;

  > .table-card {
    box-shadow: -4px 2px 12px -2px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(0, 0, 0, 0.7);
  }

  &:is(:hover, :focus-within) {
    z-index: 40;

    // Straighten, rise and grow so the whole card can be read.
    > .table-card {
      transform: rotate(calc(var(--angle) * -1)) translateY(calc(var(--card-w) * -0.42)) scale(1.18);
      box-shadow:
        0 0 0 1px rgba($color-accent, 0.9),
        0 0 22px rgba($color-accent, 0.3),
        0 18px 30px -8px rgba(0, 0, 0, 0.95);
    }
  }
}

// Marked by a player you showed your hand to: a red ring, and their name over the card.
.hand-fan__slot--marked > .table-card {
  box-shadow: 0 0 0 2px $color-primary-light, 0 0 18px rgba($color-primary-light, 0.55), -4px 2px 12px -2px rgba(0, 0, 0, 0.9);
}

.hand-mark {
  position: absolute;
  z-index: 2;
  top: calc(var(--card-w) * -0.06);
  left: 50%;
  max-width: calc(var(--card-w) * 1.1);
  padding: 1px 6px;
  overflow: hidden;
  transform: translateX(-50%);
  border: 1px solid $color-primary-light;
  background: rgba($color-primary-dark, 0.96);
  color: $color-text;
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.85);
  @include ui-label(0.55rem);
  text-overflow: ellipsis;
  white-space: nowrap;
  pointer-events: none;
}

// Discarding at random: the light skips from card to card, then rests on the one picked.
// Hovering the fan raises nothing meanwhile, so only the light moves.
.hand-fan--discarding .hand-fan__slot {
  &:is(:hover, :focus-within) {
    z-index: auto;

    > .table-card {
      transform: none;
      box-shadow: -4px 2px 12px -2px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(0, 0, 0, 0.7);
    }
  }

  &.hand-fan__slot--lit {
    z-index: 30;

    > .table-card {
      transform: translateY(calc(var(--card-w) * -0.2));
      box-shadow: 0 0 0 2px $color-accent-light, 0 0 24px rgba($color-accent, 0.6), 0 14px 24px -8px rgba(0, 0, 0, 0.95);
      transition-duration: 70ms;
    }
  }

  &.hand-fan__slot--picked > .table-card {
    transform: rotate(calc(var(--angle) * -1)) translateY(calc(var(--card-w) * -0.42)) scale(1.18);
    box-shadow: 0 0 0 2px $color-primary-light, 0 0 30px rgba($color-primary-light, 0.7), 0 18px 30px -8px rgba(0, 0, 0, 0.95);
    transition-duration: 200ms;
  }
}

// The card being dragged leaves a faint ghost in the fan and does not rise.
.hand-fan__slot--dragging {
  opacity: 0.35;

  &:is(:hover, :focus-within) > .table-card { transform: none; }
}

// Carried over your hand, the card leaves its old place (handInsert in the script) ...
.hand-fan__slot--lifted { display: none; }

// ... and a dashed golden card shows where in the fan it will land. It lies over its
// neighbours, so the whole outline shows however tightly the hand is squeezed.
.hand-fan__gap {
  position: relative;
  z-index: 30;
  flex: 0 0 auto;
  width: var(--card-w);
  height: calc(var(--card-w) * 1.397);
  margin-inline: calc(var(--card-w) * max(var(--overlap), var(--fit-overlap, 0)) * -0.5);
  transform: translateY(calc(var(--card-w) * var(--drop))) rotate(var(--angle));
  transform-origin: 50% 110%;
  border: 2px dashed $color-accent;
  border-radius: calc(var(--card-w) * 0.05);
  background: rgba($color-accent, 0.1);
  box-shadow: 0 0 16px rgba($color-accent, 0.35), inset 0 0 12px rgba($color-accent, 0.2);
  // A drop on the slot itself counts as a drop on the hand.
  pointer-events: auto;
}

// Right after a drag nothing counts as hovered until the pointer moves: a cancelled drag
// would otherwise leave its card raised and enlarged.
.commander-table--settling {
  .hand-fan__slot:is(:hover, :focus-within) {
    z-index: auto;

    > .table-card {
      transform: none;
      box-shadow: -4px 2px 12px -2px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(0, 0, 0, 0.7);
    }
  }

  .opening__slot:hover > .table-card { transform: none; }
}

.hand-fan__empty {
  display: grid;
  place-items: center;
  width: calc(var(--card-w) * 2.4);
  height: calc(var(--card-w) * 1.1);
  margin: 0;
  border: 1px dashed rgba($color-accent, 0.2);
  color: $color-text-muted;
  @include ui-label(0.6rem);
  pointer-events: auto;
}

// A tinted button (library menu, scry zone), so neighbouring actions are told apart at a glance.
@mixin library-look-tint($tint) {
  border-color: rgba($tint, 0.5);
  background: linear-gradient(180deg, rgba($tint, 0.22), rgba($tint, 0.08));
  box-shadow: inset 0 1px 0 rgba($tint, 0.18), 0 1px 2px rgba(0, 0, 0, 0.6);
  color: $tint;

  &:hover:not(:disabled) {
    border-color: $tint;
    background: linear-gradient(180deg, rgba($tint, 0.34), rgba($tint, 0.14));
    color: $color-text;
  }
}

// ── Scry zone ───────────────────────────────────────────────────────────────

@keyframes look-float-in {
  from { opacity: 0; transform: translateY(8px); }
}

// One row of controls in line with the hand controls; looked-at cards rise above it.
.look-zone {
  grid-area: look;
  justify-self: end;
  position: relative;
  --look-card-w: calc(clamp(66px, min(6.4vw, 10vh), 118px) * 0.8);
  --card-w: var(--look-card-w);
  min-width: 0;
  max-width: 100%;
  padding: 3px 6px 3px 8px;
  background: linear-gradient(180deg, rgba(16, 14, 12, 0.92), rgba(8, 7, 6, 0.94));
  // No frame of its own: the dashed drop area inside marks it. It lights up while a card is
  // dragged over it.
  border: 1px solid transparent;
  transition: border-color $transition-base, box-shadow $transition-base;

  // Under Pass turn, lined up with it.
  @media (max-width: 1699px) { justify-self: start; }

  &--active {
    border-style: solid;
    border-color: rgba($color-accent, 0.6);
    box-shadow: 0 0 20px -6px rgba($color-accent, 0.4);
  }

  header {
    display: flex;
    align-items: center;
    gap: 4px;

    h2 {
      flex: 1;
      margin: 0 6px 0 0;
      color: $color-accent;
      @include ui-label(0.6rem);
      white-space: nowrap;

      span { color: $color-text-muted; }
    }

    input { width: 3.2rem; padding: 2px 4px; }
  }
}

.look-zone__cards {
  position: absolute;
  right: -1px;
  bottom: calc(100% + 6px);
  display: flex;
  gap: 6px;
  max-width: min(80vw, 900px);
  padding: 20px 8px 6px;
  overflow-x: auto;
  scrollbar-width: thin;
  background: rgba(10, 9, 8, 0.94);
  border: 1px solid rgba($color-accent, 0.6);
  box-shadow: 0 14px 30px -10px rgba(0, 0, 0, 0.95), 0 0 20px -6px rgba($color-accent, 0.4);
}

// Only part of the layout on wide screens, below.
.look-zone__body { display: contents; }
.look-zone__empty { display: none; }
.look-zone__reach { display: none; }

// Wide screens: the column has room for Pass turn and a tall zone beside it. While you scry or
// surveil, or drag a card near it (to drop it there), the zone reaches up to the top of the hand, its
// controls at the foot, and the cards lie in it, as large as its height allows; otherwise only
// its controls show. Its width never covers Pass turn (about 13rem on the left).
@media (min-width: 1900px) {
  // Closed, its controls span the same rows at their foot, so opening it never changes the
  // HUD's height (which would refit the table).
  .look-zone {
    grid-row: 1 / 3;
    align-self: end;
  }

  // The room the open zone takes (as .look-zone--open below), never seen: measured to tell when
  // a dragged card comes near enough for the zone to open.
  .look-zone__reach {
    --look-card-w: calc(clamp(66px, min(6.4vw, 10vh), 118px) * 0.8);
    display: block;
    grid-area: look;
    grid-row: 1 / 3;
    justify-self: end;
    align-self: stretch;
    width: min(560px, calc(100% - 13rem));
    margin-top: calc(var(--look-card-w) * 0.5 + 6px);
    visibility: hidden;
    pointer-events: none;
  }

  .look-zone.look-zone--open {
    align-self: stretch;
    // The hand dock reaches 0.4 card into the battlefield (for the fan); the zone starts below
    // the battlefield's edge instead. --look-card-w is the dock's card width × 0.8.
    margin-top: calc(var(--look-card-w) * 0.5 + 6px);
    display: flex;
    flex-direction: column-reverse;
    gap: 6px;
    width: min(560px, calc(100% - 13rem));
    min-width: max-content;
  }

  // Sized by the zone, never by its cards: they scroll sideways once the row is full.
  .look-zone--open .look-zone__body {
    display: flex;
    flex: 1 1 0;
    min-height: 0;
    container-type: size;
  }

  // Open, the zone is a panel of its own floating over the HUD: the controls keep their strip,
  // the drop area gets a frame, a shadow and a gap below it.
  .look-zone.look-zone--open {
    padding: 0;
    border-color: transparent;
    background: none;
    box-shadow: none;

    header {
      padding: 3px 6px 3px 8px;
      background: linear-gradient(180deg, rgba(16, 14, 12, 0.92), rgba(8, 7, 6, 0.94));
    }

    .look-zone__body {
      margin-bottom: 4px;
      padding: 8px;
      border: 1px solid rgba($color-accent, 0.45);
      border-radius: $border-radius-md;
      background: linear-gradient(180deg, rgba(24, 21, 17, 0.97), rgba(10, 9, 8, 0.97));
      box-shadow: 0 18px 36px -8px rgba(0, 0, 0, 0.95), 0 0 0 1px rgba(0, 0, 0, 0.7), 0 0 24px -8px rgba($color-accent, 0.45);
      animation: look-float-in 0.16s ease-out;
    }
  }

  .look-zone--open.look-zone--active .look-zone__body {
    border-color: rgba($color-accent, 0.7);
  }

  .look-zone--open .look-zone__cards {
    // Up to the hand's card size, as tall as the zone allows (less its hint line and padding).
    --card-w: max(28px, min(var(--look-card-w) * 1.25, calc((100cqh - 24px) / 1.397)));
    position: static;
    flex: 1;
    align-items: flex-end;
    max-width: none;
    padding: 18px 2px 2px;
    border: 0;
    background: none;
    box-shadow: none;
  }

  .look-zone--open .look-zone__empty {
    display: grid;
    flex: 1;
    place-items: center;
    margin: 0;
    border: 1px dashed rgba($color-accent, 0.18);
    color: $color-text-muted;
    @include ui-label(0.55rem);
    text-align: center;
  }
}

.look-zone__slot {
  display: flex;
  align-items: center;
  gap: 4px;
}

// Beside the card, one above the other, so the card can take the zone's whole height.
.commander-table .look-zone__actions {
  display: flex;
  flex-direction: column;
  gap: 3px;

  button {
    min-height: 0;
    padding: 2px 6px;
    font-size: 0.52rem;
    letter-spacing: 0.06em;
  }
}

// Top blue, bottom red, graveyard purple.
:is(.commander-table, .end-step) button.look-zone__top { @include library-look-tint($color-info); }
:is(.commander-table, .end-step) button.look-zone__bottom { @include library-look-tint($color-primary-light); }
:is(.commander-table, .end-step) button.look-zone__yard { @include library-look-tint($color-arcane-light); }

.hand-bar {
  grid-area: bar;
  justify-self: center;
  // In front of the fan's cards, even a raised one (z-index 40), which would otherwise hide
  // the controls as they hang down over the bar.
  position: relative;
  z-index: 41;
  display: flex;
  align-items: center;
  justify-content: center;
  // One line, always: the rules shrink, nothing else does.
  flex-wrap: nowrap;
  gap: 6px;
  width: 100%;
  max-width: 1100px;

  > :not(.hand-bar__rule) { flex: none; }

  h2 {
    @include ui-label(0.7rem);
    color: $color-accent;
    white-space: nowrap;

    span { color: $color-text-muted; }
  }
}

.commander-table .hand-bar button.hand-bar__more {
  min-width: 28px;
  padding-inline: 6px;
  font-size: 0.9rem;
  letter-spacing: 0;
}

.hand-bar h2 { cursor: context-menu; }

.hand-bar__rule {
  flex: 1;
  min-width: 12px;
  @include rule($color-accent, 0.35);
}

// Small screens: tighter hand controls, and a narrower name beside the hand.
@media (max-width: 1279px) {
  .commander-table .hand-bar button {
    padding: 4px 8px;
    letter-spacing: 0.08em;
  }

}

// ── Opening hand ────────────────────────────────────────────────────────────

.opening {
  position: relative;
  z-index: 20;
  grid-area: 2 / 1 / 4 / 2;
  display: grid;
  place-items: center;
  padding: $spacing-4;
  // No blur here: a backdrop filter on the overlay would stop the panel's own blur seeing the board.
  background: radial-gradient(ellipse at center, rgba(3, 3, 3, 0.45), rgba(1, 1, 1, 0.8));
}

.opening__panel {
  --card-w: clamp(92px, min(10.5vw, 25vh), 210px);
  display: grid;
  justify-items: center;
  gap: $spacing-2;
  max-width: 100%;
  padding: $spacing-6 $spacing-8 $spacing-4;
  // Darker smoked glass: the table shows through, blurred.
  background: linear-gradient(180deg, rgba(8, 7, 6, 0.62), rgba(3, 3, 3, 0.72));
  border: 1px solid rgba($color-accent, 0.3);
  box-shadow: 0 2rem 5rem -1rem rgba(0, 0, 0, 0.85), inset 0 0 0 4px rgba(4, 4, 4, 0.35), inset 0 0 0 5px rgba($color-accent, 0.1);
  backdrop-filter: blur(18px) saturate(1.15);
  text-align: center;

  h2 {
    font-size: $font-size-2xl;
    letter-spacing: 0.1em;
  }
}

.opening__eyebrow {
  @include ui-label;
  color: $color-text-muted;
  letter-spacing: 0.18em;
}

.opening__note {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.opening__cards {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  max-width: calc(100vw - 6rem);
  padding: calc(var(--card-w) * 0.3) 0 calc(var(--card-w) * 0.18);
}

.opening__slot {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 6px;
  margin-inline: calc(var(--card-w) * -0.04);
  transform: translateY(calc(var(--card-w) * var(--drop) * 0.7)) rotate(calc(var(--angle) * 0.6));
  transform-origin: 50% 120%;

  > .table-card {
    box-shadow: 0 12px 26px -8px rgba(0, 0, 0, 0.95), 0 0 0 1px rgba(0, 0, 0, 0.7);
  }

  &:hover {
    z-index: 5;

    > .table-card { transform: translateY(calc(var(--card-w) * -0.12)) scale(1.06); }
  }
}

.opening__cards--choosing .opening__slot:hover > .table-card {
  box-shadow: 0 0 0 2px $color-primary-light, 0 0 22px rgba($color-primary-light, 0.45);
}

.opening__actions {
  display: flex;
  gap: $spacing-3;
  margin-top: $spacing-2;
}

.commander-table .opening__actions {
  button {
    min-width: 9rem;
    min-height: 36px;
    font-size: 0.76rem;
  }
}

// ── Restart vote ────────────────────────────────────────────────────────────

.vote {
  position: fixed;
  z-index: 46;
  inset: 0;
  display: grid;
  place-items: center;
  padding: $spacing-4;
  background: radial-gradient(ellipse at center, rgba(3, 3, 3, 0.55), rgba(1, 1, 1, 0.85));
}

.vote__panel {
  display: grid;
  justify-items: center;
  gap: $spacing-2;
  max-width: min(32rem, calc(100vw - 2rem));
  max-height: calc(100vh - 2rem);
  overflow-y: auto;
  padding: $spacing-6 $spacing-8 $spacing-4;
  background: linear-gradient(180deg, rgba(18, 16, 14, 0.97), rgba(8, 7, 6, 0.98));
  border: 1px solid rgba($color-danger, 0.45);
  box-shadow: 0 2rem 5rem -1rem rgba(0, 0, 0, 0.85), inset 0 0 0 4px rgba(4, 4, 4, 0.35), inset 0 0 0 5px rgba($color-danger, 0.15);
  text-align: center;

  h2 {
    font-size: $font-size-xl;
    letter-spacing: 0.08em;
  }
}

.vote__standings {
  display: grid;
  gap: 4px;
  margin: $spacing-1 0;
  padding: 0;
  list-style: none;
  text-align: left;

  strong {
    display: inline-block;
    min-width: 1.6em;
    color: $color-accent-light;
  }

  span {
    color: $color-text-muted;
    font-size: $font-size-sm;
  }
}

.vote__comment {
  width: 100%;
  margin: 0;
  padding: $spacing-2 $spacing-3;
  border-left: 2px solid rgba($color-accent, 0.45);
  background: rgba($color-accent, 0.05);
  text-align: left;

  blockquote {
    margin: 0;
    font-size: $font-size-sm;
    line-height: 1.5;
  }

  figcaption {
    margin-top: 2px;
    @include ui-label(0.58rem);
    color: $color-text-muted;
  }
}

.vote-banner {
  position: fixed;
  z-index: 44;
  top: 52px;
  left: 50%;
  display: flex;
  align-items: center;
  gap: $spacing-3;
  padding: 6px 8px 6px 14px;
  transform: translateX(-50%);
  border: 1px solid rgba($color-danger, 0.5);
  background: rgba(10, 9, 8, 0.9);
  box-shadow: 0 12px 30px -8px rgba(0, 0, 0, 0.9);
  color: $color-text;
  font-size: $font-size-sm;
}

// The end-step banner sits in the middle of the battlefields, where the players look.
.vote-banner--centre {
  top: 50%;
  transform: translate(-50%, -50%);
}

// ── Floating panels ─────────────────────────────────────────────────────────

.table-panel {
  position: fixed;
  z-index: 30;
  display: grid;
  gap: $spacing-2;
  padding: $spacing-3 $spacing-4;
  @include table-glass;

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: $spacing-2;
  }

  h2 {
    font-size: 0.8rem;
    letter-spacing: 0.1em;
    overflow-wrap: anywhere;
  }
}

.pile-panel {
  --card-w: 72px;
  left: 10px;
  top: 56px;
  // A column, so the cards take whatever room the panel has. Until the player sizes it by the
  // grip in the lower right corner, it grows with larger cards: at least four in a row, as
  // tall as they need up to the foot of the screen. A size set by the grip is kept.
  display: flex;
  flex-direction: column;
  width: min(max(420px, calc(var(--card-w) * 4 + 120px)), calc(100vw - 20px));
  min-width: 300px;
  min-height: 180px;
  max-width: calc(100vw - 20px);
  max-height: calc(100vh - 76px);
  overflow: hidden;
  resize: both;

  > * { flex: none; }

  h2 span { color: $color-text-muted; }
}

.pile-panel__tools {
  display: flex;
  align-items: center;
  gap: $spacing-2;

  > input {
    flex: 1;
    min-width: 0;
  }
}

// The card size slider, as in the cardpool: a gilt diamond on a thin line.
.pile-card-size {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  height: 31px;
  padding: 0 10px;
  border: 1px solid rgba($color-accent, 0.3);
  background: rgba(3, 3, 3, 0.85);
  color: $color-text-muted;
  cursor: var(--cursor-pointer, pointer);

  &:hover,
  &:focus-within { color: $color-accent; }

  &__icon {
    flex-shrink: 0;
    width: 16px;
    height: 16px;

    &--small {
      width: 13px;
      height: 13px;
    }
  }

  &__range {
    width: 96px;
    height: 16px;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: var(--cursor-pointer, pointer);
    appearance: none;

    &:focus { outline: none; }

    &::-webkit-slider-runnable-track {
      height: 2px;
      background: rgba($color-accent, 0.35);
    }

    &::-moz-range-track {
      height: 2px;
      background: rgba($color-accent, 0.35);
    }

    &::-webkit-slider-thumb {
      width: 10px;
      height: 10px;
      margin-top: -4px;
      border: 0;
      background: $color-accent;
      transform: rotate(45deg);
      appearance: none;
    }

    &::-moz-range-thumb {
      width: 10px;
      height: 10px;
      border: 0;
      border-radius: 0;
      background: $color-accent;
      transform: rotate(45deg);
    }

    &:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 3px rgba($color-accent, 0.3); }
    &:focus-visible::-moz-range-thumb { box-shadow: 0 0 0 3px rgba($color-accent, 0.3); }
  }
}

.pile-panel__order {
  color: $color-text-muted;
  @include ui-label(0.55rem);
}

.pile-cards {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 8px 6px;
  min-height: 0;
  padding: 2px;
  overflow: auto;
  list-style: none;

  // Fills the panel below the search, however the player sized it.
  .pile-panel > & { flex: 1 1 auto; }

  li {
    display: grid;
    justify-items: center;
    gap: 2px;
  }

  li > span {
    color: $color-text-muted;
    font-family: $font-family-ui;
    font-size: 0.62rem;
    font-variant-numeric: tabular-nums;
  }
}

// Its size follows the grip in the lower right corner, and is kept for the next time it opens.
// Placed by its left edge, so the grip widens it to the right.
.log-panel {
  --log-w: min(460px, calc(100vw - 20px));
  left: calc(100vw - var(--log-w) - 10px);
  top: 56px;
  width: var(--log-w);
  min-width: min(260px, calc(100vw - 20px));
  max-width: calc(100vw - 20px);
  height: min(55vh, calc(100vh - 80px));
  min-height: 140px;
  max-height: calc(100vh - 20px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  resize: both;

  > header { flex: none; }

  h2 span { color: $color-text-muted; }

  // A temporary log, dragged out by a player's name: smaller, with a dashed edge.
  &--temp {
    --log-w: min(380px, calc(100vw - 20px));
    height: min(320px, calc(100vh - 80px));
    border-style: dashed;
    border-color: rgba($color-accent, 0.3);
  }

  // Locked: it stays where it is.
  &--locked > header { cursor: default; }

  // Locked onto the table: lies at its spot there (in table pixels), and zooms and pans with it.
  &--table {
    position: absolute;
    top: var(--lock-y) !important;
    right: auto !important;
    bottom: auto !important;
    left: var(--lock-x) !important;
    max-width: none;
    max-height: none;
    transform: scale(var(--lock-scale, 1));
    transform-origin: 0 0;
    pointer-events: auto;
  }
}

// In the public chat, under its head: whether spectators may write (any player switches it).
.public-spectators {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  padding: 6px $spacing-3;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  color: $color-text-muted;
  font-family: $font-family-ui;
  font-size: 0.72rem;
  cursor: pointer;

  input { accent-color: $color-accent; }
}

// A chat in a window of its own (UIChatWindow), locked as a log is.
.chat.table-chat--locked :deep(.chat__head) { cursor: default; }

.chat.table-chat--table {
  position: absolute;
  top: var(--lock-y) !important;
  right: auto !important;
  bottom: auto !important;
  left: var(--lock-x) !important;
  transform: scale(var(--lock-scale, 1));
  transform-origin: 0 0;
  // On the table its glass cannot blur what lies beneath: opaque, so the seats do not show through.
  background: linear-gradient(180deg, rgb(12, 11, 9), rgb(5, 5, 5));
  pointer-events: auto;
}

.log-tools {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.commander-table :is(.log-panel, .table-chat) header button.log-tool {
  min-height: 26px;
  height: 26px;
  max-width: 150px;
  padding: 0 8px;
  overflow: hidden;
  border: 1px solid rgba($color-accent, 0.25);
  border-radius: $border-radius-md;
  background: rgba(0, 0, 0, 0.25);
  box-shadow: none;
  color: $color-text-muted;
  font-family: $font-family-ui;
  font-size: 0.7rem;
  font-weight: $font-weight-semibold;
  letter-spacing: 0;
  white-space: nowrap;
  text-overflow: ellipsis;

  &:hover,
  &:focus-visible {
    border-color: rgba($color-accent, 0.55);
    color: $color-accent-light;
  }

  &.log-tool--icon {
    display: grid;
    place-items: center;
    width: 26px;
    padding: 0;
  }

  &.log-tool--on {
    border-color: rgba($color-accent, 0.6);
    background: rgba($color-accent, 0.14);
    color: $color-accent-light;
  }
}

// Which players' lines the log shows, between its title and the lines.
.log-filter {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 0;
  padding: 6px 8px;
  border: 1px solid rgba($color-accent, 0.14);
  border-radius: $border-radius-md;
  background: rgba(0, 0, 0, 0.2);
  font-family: $font-family-ui;
  font-size: 0.72rem;

  legend {
    float: left;
    width: 100%;
    margin-bottom: 2px;
    color: $color-text-muted;
    font-size: 0.64rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: $color-text;
    cursor: var(--cursor-pointer, pointer);
  }

  input[type='checkbox'] {
    margin: 0;
    padding: 0;
    accent-color: $color-accent;
  }
}

// Newest line at the bottom; hover a card name to see the card.
.log-list {
  flex: 1 1 auto;
  display: grid;
  align-content: start;
  gap: 4px;
  min-height: 0;
  margin: 0;
  padding: 2px 4px 2px 0;
  overflow: auto;
  list-style: none;
  font-size: 0.78rem;
  line-height: 1.4;
  scrollbar-width: thin;

  li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 8px;
    padding: 3px 0;
    border-bottom: 1px solid rgba($color-accent, 0.07);
  }

  // A new turn stands out as a single red band, so the log reads turn by turn.
  li.log-list__turn {
    align-items: center;
    margin-top: 6px;
    padding: 4px 6px;
    border: 0;
    border-left: 3px solid $color-primary-light;
    background: linear-gradient(90deg, rgba($color-primary, 0.38), rgba($color-primary, 0.06));

    p {
      overflow: hidden;
      color: #f0a593;
      font-family: $font-family-ui;
      font-size: 0.72rem;
      font-weight: $font-weight-semibold;
      letter-spacing: 0;
      white-space: nowrap;
      text-overflow: ellipsis;
      overflow-wrap: normal;
    }

    strong { color: #ffc4b4; }

    time { opacity: 1; color: $color-primary-light; }

    // The player whose turn it starts, on a gilt plate.
    .log-list__on-turn {
      padding: 0 5px;
      border-radius: 3px;
      background: rgba($color-accent, 0.22);
      box-shadow: inset 0 0 0 1px rgba($color-accent, 0.55);
      color: $color-accent-light;
    }
  }

  // From the table settings (rolls, seating, the turn timer), not the game: a faint blue band.
  li.log-list__table {
    padding-inline: 6px;
    border-bottom-color: transparent;
    border-radius: 3px;
    background: rgba($color-info, 0.08);
    box-shadow: inset 2px 0 0 rgba($color-info, 0.45);
  }

  // How often the same line came in a row.
  .log-list__repeat {
    display: inline-block;
    margin-left: 6px;
    padding: 0 5px;
    border-radius: 999px;
    background: rgba($color-accent, 0.16);
    color: $color-accent-light;
    font-family: $font-family-ui;
    font-size: 0.68rem;
    font-weight: $font-weight-semibold;
    font-variant-numeric: tabular-nums;
    line-height: 1.5;
    vertical-align: 1px;
  }

  // The name on a line that counts cards: underlined, and a click opens the line out to name them.
  .log-name--more {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 2px;
    cursor: pointer;
  }

  // The cards such a line counts, one to a row under it.
  .log-list__details {
    grid-column: 2;
    display: grid;
    gap: 1px;
    margin: 0;
    padding: 0 0 0 10px;
    border-left: 1px solid rgba($color-accent, 0.25);
    list-style: none;

    li {
      display: block;
      padding: 0;
      border: 0;
    }
  }

  // Lines by the player on turn: a gilt edge and a marker before the name.
  li.log-list__active {
    padding-left: 6px;
    box-shadow: inset 2px 0 0 rgba($color-accent, 0.75);

    strong::before {
      content: '▸';
      margin-right: 3px;
      color: $color-accent;
    }
  }

  time {
    color: $color-text-muted;
    font-variant-numeric: tabular-nums;
    opacity: 0.7;
  }

  p {
    margin: 0;
    color: $color-text;
    overflow-wrap: anywhere;
  }

  strong {
    color: $color-accent-light;
    font-weight: $font-weight-semibold;
  }
}

// A player's name: dragged out of the log, it opens a log of only their lines.
.log-name {
  cursor: grab;
  touch-action: none;
  user-select: none;
}

// The game log's button in the bar, and its padlock once the log is locked.
.table-bar__tools > .log-toggle {
  display: flex;
  align-items: stretch;
  height: 26px;

  > button {
    box-sizing: border-box;
    height: 26px;
    min-height: 26px;
    line-height: 1;
  }

  &--locked > button.stack-toggle {
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
  }
}

.commander-table .table-bar__tools button.log-toggle__lock {
  display: grid;
  place-items: center;
  width: 26px;
  padding: 0;
  border-left: 0;
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
  color: $color-accent-light;
  background: rgba($color-accent, 0.14);
}

.log-card {
  color: $color-accent;
  text-decoration: underline dotted rgba($color-accent, 0.6);
  text-underline-offset: 2px;
  cursor: help;

  &:hover { color: $color-accent-light; }
}

// Placed beside the rectangle that was just drawn, by inline left/top.
.node-panel {
  z-index: 32;
  width: min(290px, calc(100vw - 20px));

  label {
    display: grid;
    gap: 3px;

    span {
      @include ui-label(0.58rem);
      color: $color-text-muted;
    }
  }

  // One line to start; grows with Shift+Enter, never by dragging.
  textarea {
    width: 100%;
    min-height: 0;
    max-height: 9em;
    overflow-y: auto;
    resize: none;
    line-height: 1.35;
  }
}

.node-panel__hint {
  margin: 0;
  color: $color-text-muted;
  font-size: 0.72rem;
  line-height: 1.35;
}

// Placed beside the Token button at the board's left edge by inline left/bottom.
.token-panel {
  z-index: 32;
  width: min(300px, calc(100vw - 20px));

  label {
    display: grid;
    gap: 3px;

    span {
      @include ui-label(0.58rem);
      color: $color-text-muted;
    }
  }
}

// Base power / toughness: two short fields around a slash, then Set (and Clear).
.card-menu__pt {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 6px;
  margin-top: $spacing-2;

  input { min-width: 0; text-align: center; }

  > span { color: $color-text-muted; }
}

// Over the hand, the scry zone and the battlefield (up to 41); under the banners and votes (44+).
.card-menu {
  // Wide enough for Tap, Flip and Transform (with their keys) in one row.
  z-index: 43;
  width: min(340px, calc(100vw - 16px));
  max-height: calc(100vh - 16px);
  overflow: auto;

  > p {
    color: $color-text-muted;
    font-size: $font-size-sm;
    overflow-wrap: anywhere;
  }

  details {
    border-top: 1px solid rgba($color-accent, 0.14);
    padding-top: $spacing-2;
  }

  // The section toggles (Move card, Counters, Edit note) read as buttons, with a chevron
  // that turns when the section is open.
  summary {
    justify-content: space-between;
    width: 100%;
    list-style: none;

    &::-webkit-details-marker { display: none; }

    &::after {
      content: '▸';
      margin-left: $spacing-2;
      color: $color-accent;
      transition: transform $transition-fast;
    }
  }

  details[open] > summary {
    margin-bottom: 6px;
    border-color: $color-accent;
    color: $color-accent-light;

    &::after { transform: rotate(90deg); }
  }

  textarea {
    width: 100%;
    margin-bottom: 6px;
  }
}

.card-menu__tax {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 0;
  border-top: 1px solid rgba($color-accent, 0.14);
  font-size: $font-size-sm;

  > span {
    flex: 1;
    color: $color-text-muted;
  }

  strong {
    color: $color-accent-light;
    font-family: $font-family-ui;
  }

  small { font-size: 0.7rem; }
}

.card-menu__counter {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;

  span {
    flex: 1;
    color: $color-text-muted;
    font-family: $font-family-ui;
    font-size: $font-size-sm;
  }

  strong {
    min-width: 1.6rem;
    color: $color-accent-light;
    font-family: $font-family-ui;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
}

.card-menu__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;

  input {
    flex: 1;
    width: 100px;
  }
}

.library-menu {
  // Wide enough for the count, Scry, Surveil and Mill in one row.
  width: min(320px, calc(100vw - 16px));

  header h2 span {
    color: $color-text-muted;
    font-size: $font-size-sm;
  }
}

.hand-menu header h2 span {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.hand-menu__show {
  display: grid;
  gap: 6px;
  padding-top: $spacing-2;
  border-top: 1px solid rgba($color-accent, 0.14);

  label {
    display: grid;
    gap: 4px;
  }

  span {
    color: $color-text-muted;
    @include ui-label(0.58rem);
  }

  p {
    color: $color-text-muted;
    font-size: 0.75rem;
  }
}

.hand-menu__shown {
  display: grid;
  gap: 4px;
  padding-top: $spacing-2;
  border-top: 1px solid rgba($color-accent, 0.14);

  p {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-2;
    color: $color-accent-light;
    font-size: $font-size-sm;
  }
}

// A hand shown to you, fanned out in the middle of the screen. Centred by its auto margins
// until you drag it somewhere else by its title.
.reveal-panel {
  --card-w: clamp(84px, min(9vw, 21vh), 170px);
  inset: 0;
  z-index: 32;
  width: fit-content;
  max-width: calc(100vw - 2rem);
  height: fit-content;
  margin: auto;
  justify-items: center;

  h2 span { color: $color-text-muted; }
  header { width: 100%; }
}

.reveal-panel__hint {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.reveal-panel__cards {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  max-width: calc(100vw - 4rem);
  padding: calc(var(--card-w) * 0.25) calc(var(--card-w) * 0.2) calc(var(--card-w) * 0.14);
}

.reveal-panel__slot {
  position: relative;
  margin-inline: calc(var(--card-w) * var(--overlap) * -0.35);
  transform: translateY(calc(var(--card-w) * var(--drop) * 0.7)) rotate(calc(var(--angle) * 0.6));
  transform-origin: 50% 120%;

  > .table-card {
    box-shadow: 0 12px 26px -8px rgba(0, 0, 0, 0.95), 0 0 0 1px rgba(0, 0, 0, 0.7);
  }

  &:hover {
    z-index: 5;

    > .table-card { transform: translateY(calc(var(--card-w) * -0.14)) scale(1.08); }
  }

  &--marked > .table-card {
    box-shadow: 0 0 0 3px $color-primary-light, 0 0 22px rgba($color-primary-light, 0.6), 0 12px 26px -8px rgba(0, 0, 0, 0.95);
  }
}

.library-menu__look {
  flex-wrap: nowrap;

  input {
    flex: 0 0 3.4rem;
    width: 3.4rem;
  }

  button { flex: 1; }
}

// Scry, surveil and mill each have their own tint, so they are told apart at a glance.
:is(.commander-table, .end-step) button.library-menu__scry { @include library-look-tint($color-info); }
:is(.commander-table, .end-step) button.library-menu__surveil { @include library-look-tint($color-arcane-light); }
:is(.commander-table, .end-step) button.library-menu__mill { @include library-look-tint($color-primary-light); }

.library-menu__basic span {
  overflow-wrap: anywhere;

  small { color: $color-accent-light; }
}

.library-menu__empty {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

// The Search library modal: your basic lands side by side, each with its two buttons below.
.library-search__basics {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: $spacing-4;
  margin: $spacing-2 0;
  padding: 0;
  list-style: none;
}

.library-search__basic {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 7.5rem;
}

.library-search__card {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 63 / 88;
  margin-bottom: 4px;
  border-radius: 4.5%;
  background: $color-bg-sunken;
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.7);

  img {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 4.5%;
  }
}

.library-search__name {
  padding: $spacing-2;
  color: $color-text;
  font-size: $font-size-sm;
}

.library-search__count {
  position: absolute;
  right: -6px;
  bottom: -6px;
  min-width: 1.9rem;
  padding: 2px 6px;
  border: 1px solid rgba($color-accent, 0.55);
  background: $color-bg-sunken;
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-variant-numeric: tabular-nums;
}

.library-search__notice { max-width: 32rem; }

.card-preview {
  position: fixed;
  z-index: 50;
  pointer-events: none;
  filter: drop-shadow(0 14px 30px rgba(0, 0, 0, 0.9));

  img {
    display: block;
    width: 100%;
    border-radius: 4.5%;
  }

  &__sheen {
    border-radius: 4.5%;
  }

  figcaption {
    padding: $spacing-3 $spacing-4;
    border: 1px solid rgba($color-accent, 0.55);
    background: linear-gradient(180deg, #1b1712, #0c0a08);
    color: $color-accent-light;
    font-family: $font-family-ui;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  p {
    margin-top: 6px;
    color: $color-text;
    font-family: $font-family-base;
    text-transform: none;
    letter-spacing: normal;
    white-space: pre-line;
  }
}
</style>
