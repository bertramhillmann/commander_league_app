<script setup lang="ts">
import { LIBRARY_TOP, PLAY_ZONES, PT_COUNTERS, formatCounter, type PlayPlacement, type PlayZone, type TableAction, type TableCard, type TableEvent, type TableFelt, type TablePlayer, type TableView } from '~/utils/play'
import { fetchCardByName, getCardImageUrl } from '~/services/scryfallService'

useHead({ title: 'Commander Table · LCL' })

const state = shallowRef<TableView>()
const message = ref('')
const finishedGame = ref('')
const deletedGame = ref(false)
const savingTurn = ref(false)
const finishOpen = ref(false)
const recording = ref(false)
const { isAdmin } = useAuth()
const route = useRoute()
const { connected, send } = usePlaySocket({
  table: String(route.params.id),
  receive(event) {
    if (event.type === 'table') {
      if (state.value?.savedAt !== event.state.savedAt) savingTurn.value = false
      state.value = event.state
    } else if (event.type === 'error') {
      message.value = event.message
      savingTurn.value = false
      recording.value = false
    } else if (event.type === 'finished') {
      finishedGame.value = event.gameId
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
    closeMenu()
  },
})

const cards = computed(() => state.value?.cards ?? [])
const players = computed(() => state.value?.players ?? [])
const you = computed(() => state.value?.you ?? '')
const self = computed(() => players.value.find(player => player.key === you.value))
const canPlay = computed(() => connected.value && !savingTurn.value && !finishOpen.value && Boolean(self.value && !self.value.conceded))
const savedTime = computed(() => state.value?.savedAt
  ? new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(state.value.savedAt)
  : '')
// Watching without a seat: everything public is shown, nothing can be changed.
const spectating = computed(() => Boolean(state.value?.spectator))
// Opponents in turn order, starting with the player after you, so they sit around the table as seated.
const opponents = computed(() => {
  const seat = players.value.findIndex(player => player.key === you.value)
  if (seat < 0) return players.value
  return [...players.value.slice(seat + 1), ...players.value.slice(0, seat)]
})
// Up to three players your own seat keeps the lower row to itself, the full width of the board.
const upper = computed(() => opponents.value.slice(0, self.value && players.value.length <= 3
  ? opponents.value.length
  : Math.ceil(opponents.value.length / 2)))
const lower = computed(() => [...opponents.value.slice(upper.value.length), ...(self.value ? [self.value] : [])])
const hand = computed(() => cards.value.filter(card => card.zone === 'hand'))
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
const turnPlayer = computed(() => players.value.find(player => player.key === state.value?.turn))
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
// 0 at full health, 1 at death: the nearer of 0 life or 21 damage from one commander.
// Squared, so the tile warms slowly at first and turns red fast near the end.
function danger(player: TablePlayer) {
  const life = Math.min(1, Math.max(0, 1 - player.life / 40))
  const damage = Math.max(0, ...threats(player).map(commander => Math.min(1, (player.damage[commander.id] ?? 0) / 21)))
  const worst = Math.max(life, damage)
  return Number((worst * worst).toFixed(3))
}
function artStyle(image?: string) {
  return image ? { backgroundImage: `url(${JSON.stringify(image)})` } : undefined
}
// Shift-click changes life by 5.
function lifeStep(player: TablePlayer, sign: 1 | -1, event: MouseEvent) {
  act({ type: 'life', player: player.key, delta: sign * (event.shiftKey ? 5 : 1) })
}
// Click a commander chip for one more damage, right-click (or Shift-click) for one less.
function damageStep(player: TablePlayer, commander: string, sign: 1 | -1) {
  if (sign < 0 && !(player.damage[commander] ?? 0)) return
  act({ type: 'damage', player: player.key, commander, delta: sign })
}

function act(action: TableAction) {
  if (!canPlay.value) return
  message.value = ''
  if (send({ type: 'action', action }) && action.type === 'pass') savingTurn.value = true
}

function toggleStack() {
  if (state.value) act({ type: 'stack', open: !state.value.stackOpen })
}

function openFinishForm() {
  message.value = ''
  finishOpen.value = true
}

function finishGame(placements: PlayPlacement[]) {
  if (!connected.value || recording.value) return
  message.value = ''
  recording.value = send({ type: 'finish', placements })
}

// ── Table settings ──────────────────────────────────────────────────────────

const settingsOpen = ref(false)
// Personal view settings live in this browser only; other players keep their own.
const felt = ref<TableFelt>('green')
const showMats = ref(true)
// Seats whose zones you collapsed into a row under their battlefield, by player key.
const compactSeats = ref<string[]>([])
const VIEW_KEY = 'lcl-table-view'
onMounted(() => {
  try {
    const saved = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}')
    if (saved.felt === 'ember' || saved.felt === 'green') felt.value = saved.felt
    if (typeof saved.showMats === 'boolean') showMats.value = saved.showMats
    if (Array.isArray(saved.compactSeats)) compactSeats.value = saved.compactSeats.filter((key: unknown) => typeof key === 'string').slice(0, 50)
  } catch {
    // Unreadable settings fall back to the defaults.
  }
})
watch([felt, showMats, compactSeats], () => {
  localStorage.setItem(VIEW_KEY, JSON.stringify({ felt: felt.value, showMats: showMats.value, compactSeats: compactSeats.value }))
})
function setCompact(player: TablePlayer, value: boolean) {
  const others = compactSeats.value.filter(key => key !== player.key)
  compactSeats.value = value ? [...others, player.key].slice(-50) : others
}
// Your own mat always shows; other players' only while you want to see them.
function playmatOf(player: TablePlayer) {
  return player.key === you.value || showMats.value ? player.playmat : undefined
}
function savePlaymat(url: string) {
  message.value = ''
  send({ type: 'playmat', url })
}
function saveTapLeft(left: boolean) {
  message.value = ''
  send({ type: 'tap', left })
}

// Rolls and seat changes pop up for everyone at the table, then fade.
const toasts = ref<TableEvent[]>([])
let seenEvents: Set<string> | undefined
watch(() => state.value?.events, (events) => {
  if (!events) return
  const fresh = seenEvents ? events.filter(event => !seenEvents!.has(event.id)) : []
  seenEvents = new Set(events.map(event => event.id))
  for (const event of fresh) {
    toasts.value = [...toasts.value.slice(-2), event]
    setTimeout(() => { toasts.value = toasts.value.filter(entry => entry.id !== event.id) }, 7000)
  }
})

function toBottom(card: TableCard) {
  act({ type: 'move', id: card.id, zone: 'library', bottom: true })
}

const peekCount = ref(1)
const millCount = ref(3)
const lookMode = ref<'scry' | 'surveil' | ''>('')
const cardCount = (value: unknown) => Math.min(100, Math.max(1, Math.floor(Number(value)) || 1))

function look(mode: 'scry' | 'surveil') {
  lookMode.value = mode
  act({ type: 'look', count: cardCount(peekCount.value) })
}

function mill() {
  act({ type: 'mill', count: cardCount(millCount.value) })
}

// Scry offers top or bottom, surveil top or graveyard; cards dropped in by hand get all three.
function placeLooked(card: TableCard, where: 'top' | 'bottom' | 'graveyard') {
  if (where === 'graveyard') act({ type: 'move', id: card.id, zone: 'graveyard' })
  else act({ type: 'move', id: card.id, zone: 'library', bottom: where === 'bottom' })
}

watch(() => looking.value.length, (count) => {
  if (!count) lookMode.value = ''
})

// The seats fill the board at 100%; the wheel zooms in towards the pointer and,
// once zoomed, left- or middle-dragging the table pans. The camera never shows past the edges.
const viewport = ref<HTMLElement>()
const camera = reactive({ x: 0, y: 0, zoom: 1 })
let pan: { x: number, y: number, startX: number, startY: number, pointer: number } | undefined
const panning = ref(false)

function clampCamera() {
  const width = viewport.value?.clientWidth ?? 0
  const height = viewport.value?.clientHeight ?? 0
  camera.zoom = Math.min(3, Math.max(1, camera.zoom))
  camera.x = Math.min(0, Math.max(width * (1 - camera.zoom), camera.x))
  camera.y = Math.min(0, Math.max(height * (1 - camera.zoom), camera.y))
}

function resetZoom() {
  camera.x = 0
  camera.y = 0
  camera.zoom = 1
}

function zoom(event: WheelEvent) {
  if (!viewport.value || event.shiftKey) return
  event.preventDefault()
  const bounds = viewport.value.getBoundingClientRect()
  const x = event.clientX - bounds.left
  const y = event.clientY - bounds.top
  const next = Math.max(1, Math.min(3, camera.zoom * Math.exp(-event.deltaY * 0.0014)))
  const ratio = next / camera.zoom
  camera.x = x - (x - camera.x) * ratio
  camera.y = y - (y - camera.y) * ratio
  camera.zoom = next
  clampCamera()
}

function startPan(event: PointerEvent) {
  const target = event.target as Element
  // Right-dragging empty battlefield draws a selection rectangle, zoomed or not.
  if (event.button === 2) {
    if (canPlay.value && target.closest('.seat__field') && !target.closest('.table-card, button, input, select, textarea, a')) startMarquee(event)
    return
  }
  // Left- or middle-dragging anything but a card or a control moves the board.
  if (event.button !== 0 && event.button !== 1) return
  if (event.button === 0 && target.closest('.table-card, button, input, select, textarea, a, .zone, .life-tile')) return
  event.preventDefault()
  closeMenu()
  viewport.value?.setPointerCapture(event.pointerId)
  pan = { x: event.clientX - camera.x, y: event.clientY - camera.y, startX: event.clientX, startY: event.clientY, pointer: event.pointerId }
  panning.value = true
}

function movePan(event: PointerEvent) {
  moveMarquee(event)
  if (pan?.pointer !== event.pointerId) return
  camera.x = event.clientX - pan.x
  camera.y = event.clientY - pan.y
  clampCamera()
}

function stopPan(event?: PointerEvent) {
  endMarquee()
  // A left click on empty felt, not a drag, still clears the selection.
  if (event && pan?.pointer === event.pointerId && event.type === 'pointerup' && event.button === 0
    && Math.abs(event.clientX - pan.startX) < 4 && Math.abs(event.clientY - pan.startY) < 4
    && !(event.shiftKey || event.ctrlKey || event.metaKey)) clearSelection()
  pan = undefined
  panning.value = false
}

// ── Selection: several of your battlefield cards handled at once ───────────

const selected = shallowRef<ReadonlySet<string>>(new Set())
const selectedCards = computed(() => cards.value.filter(card => selected.value.has(card.id)))
const selectable = (card: TableCard) => card.zone === 'battlefield' && card.controller === you.value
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
  selected.value = new Set(cards.value.filter(selectable).map(card => card.id))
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
  // Windows opens the context menu when the right button comes up, wherever the drag ended.
  const blockMenu = (event: Event) => event.preventDefault()
  window.addEventListener('contextmenu', blockMenu, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('contextmenu', blockMenu, { capture: true }), 300)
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

// Cards that leave the battlefield or your control drop out of the selection.
watch(cards, (list) => {
  if (!selected.value.size) return
  const keep = new Set(list.filter(card => selected.value.has(card.id) && selectable(card)).map(card => card.id))
  if (keep.size !== selected.value.size) selected.value = keep
})

// Batches stay well under the socket's message size limit.
function moveCards(entries: Array<{ id: string, x?: number, y?: number }>, zone: PlayZone, options: { controller?: string, bottom?: boolean } = {}) {
  const size = entries.some(entry => entry.x !== undefined) ? 40 : 60
  for (let index = 0; index < entries.length; index += size) {
    act({ type: 'moveMany', cards: entries.slice(index, index + size), zone, ...options })
  }
}

function moveSelected(zone: PlayZone, options: { bottom?: boolean } = {}) {
  moveCards(selectedCards.value.map(card => ({ id: card.id })), zone, options)
  if (zone !== 'battlefield') clearSelection()
}

// Taps every selected card, or untaps them all when they already are.
function tapSelected(tapped = selectedCards.value.some(card => !card.tapped)) {
  const entries = selectedCards.value.map(card => ({ id: card.id }))
  for (let index = 0; index < entries.length; index += 60) act({ type: 'tapMany', cards: entries.slice(index, index + 60), tapped })
}

// Where a battlefield card sits now, as a percentage of its own battlefield.
function fieldPosition(id: string) {
  const element = viewport.value?.querySelector<HTMLElement>(`.seat__card[data-card-id="${CSS.escape(id)}"]`)
  const field = element?.closest<HTMLElement>('.seat__field')
  if (!element || !field) return undefined
  const rect = element.getBoundingClientRect()
  const bounds = field.getBoundingClientRect()
  return { x: (rect.left - bounds.left) / bounds.width * 100, y: (rect.top - bounds.top) / bounds.height * 100 }
}

// Fan the hand out along a shallow arc: wider and steeper the more cards you hold.
const fan = computed(() => {
  const count = hand.value.length
  const spread = Math.min(16, count * 2.5)
  const overlap = Math.min(0.62, Math.max(0.1, 0.1 + (count - 4) * 0.055))
  return hand.value.map((card, index) => {
    const t = count > 1 ? (index - (count - 1) / 2) / ((count - 1) / 2) : 0
    return {
      card,
      style: {
        '--angle': `${(t * spread).toFixed(2)}deg`,
        '--drop': (t * t * spread / 16 * 0.14).toFixed(3),
        '--overlap': overlap.toFixed(3),
      },
    }
  })
})

const dragging = shallowRef<TableCard>()
// The selection travels with a dragged card that belongs to it.
let dragGroup: string[] = []
// Where on the card the pointer picked it up, as a fraction of its size.
const grab = { x: 0.5, y: 0.5 }
function startDrag(card: TableCard, event: DragEvent) {
  if (!canPlay.value || card.controller !== you.value || !event.dataTransfer) return event.preventDefault()
  closeMenu()
  dragging.value = card
  dragGroup = selected.value.has(card.id) && selected.value.size > 1 ? [...selected.value] : []
  if (!dragGroup.length && card.zone === 'battlefield') clearSelection()
  const rect = (event.target as HTMLElement).getBoundingClientRect()
  grab.x = rect.width ? (event.clientX - rect.left) / rect.width : 0.5
  grab.y = rect.height ? (event.clientY - rect.top) / rect.height : 0.5
  event.dataTransfer.setData('text/plain', 'Commander card')
  event.dataTransfer.effectAllowed = 'move'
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
  const group = dragGroup
  dragging.value = undefined
  dragGroup = []
  if (!card) return
  // A selection goes to each card's owner's pile, wherever it is dropped.
  if (group.length && zone !== 'battlefield') return moveSelected(zone)
  if (player && zone !== 'battlefield' && player !== card.owner) return
  if (zone === 'battlefield') {
    const field = event.currentTarget as HTMLElement
    const bounds = field.getBoundingClientRect()
    // Measured on screen, so the size already includes the zoom.
    const probe = field.querySelector<HTMLElement>('.seat__probe')?.getBoundingClientRect()
    const width = probe?.width || 70 * camera.zoom
    const height = probe?.height || 98 * camera.zoom
    const x = (event.clientX - bounds.left - grab.x * width) / bounds.width * 100
    const y = (event.clientY - bounds.top - grab.y * height) / bounds.height * 100
    const anchor = group.length ? fieldPosition(card.id) : undefined
    if (anchor) {
      // The whole selection moves by the same offset, keeping its layout.
      const round = (value: number) => Math.round(value * 100) / 100
      moveCards(group.flatMap((id) => {
        const from = fieldPosition(id)
        return from ? [{ id, x: round(from.x + x - anchor.x), y: round(from.y + y - anchor.y) }] : []
      }), zone, { controller: player })
      return
    }
    act({ type: 'move', id: card.id, zone, controller: player, x, y })
  } else {
    act({ type: 'move', zone, id: card.id, bottom: zone === 'library' && Boolean(state.value?.bottomRemaining) })
  }
}

const menu = ref({ id: '', x: 0, y: 0 })
const hoveredId = ref('')
const alt = ref(false)
const counterName = ref('Loyalty')
const note = ref('')
const tokenOpen = ref(false)
const tokenName = ref('')
const tokenNote = ref('')
const libraryFilter = ref('')
const library = computed(() => state.value?.library)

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

function closePile() {
  if (pile.value?.library) act({ type: 'closeSearch' })
  viewing.value = undefined
}

const pile = computed(() => {
  if (library.value) return { title: 'Your library', library: true, cards: library.value }
  const shown = viewing.value
  if (!shown) return undefined
  const owner = players.value.find(player => player.key === shown.player)
  return {
    title: `${owner?.key === you.value ? 'Your' : `${owner?.name}'s`} ${PLAY_ZONES[shown.zone].toLowerCase()}`,
    library: false,
    // Cards enter a zone at the end of the list, so the newest is the top card.
    cards: cards.value.filter(card => card.zone === shown.zone && card.owner === shown.player).reverse(),
  }
})

const pileCards = computed(() => {
  const filter = libraryFilter.value.trim().toLowerCase()
  return (pile.value?.cards ?? [])
    .map((card, index) => ({ card, position: index + 1 }))
    .filter(({ card }) => !filter || card.name?.toLowerCase().includes(filter))
})

// Alt-inspect shows the card beside the pointer, flipping sides near the window edges.
const pointer = reactive({ x: 0, y: 0 })
function trackPointer(event: MouseEvent) {
  pointer.x = event.clientX
  pointer.y = event.clientY
}
const allVisibleCards = computed(() => [...cards.value, ...(state.value?.library ?? [])])
const menuCard = computed(() => allVisibleCards.value.find(card => card.id === menu.value.id))
const hovered = computed(() => allVisibleCards.value.find(card => card.id === (hoveredId.value || menu.value.id)))
const preview = computed(() => alt.value && hovered.value?.name ? hovered.value : undefined)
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
  if (!card.name && card.controller !== you.value) return
  note.value = card.note ?? ''
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  menu.value = {
    id: card.id,
    x: Math.max(8, Math.min(event.clientX || bounds.right, window.innerWidth - 284)),
    y: Math.max(8, Math.min(event.clientY || bounds.top, window.innerHeight - 360)),
  }
}

function closeMenu() {
  menu.value.id = ''
}

function hover(card: TableCard | null) {
  hoveredId.value = card?.id ?? ''
}

function moveFromMenu(zone: PlayZone, options: { bottom?: boolean, faceDown?: boolean } = {}) {
  if (!menuCard.value) return
  act({ type: 'move', id: menuCard.value.id, zone, ...options })
  closeMenu()
}

function cardAction(type: 'tap' | 'flip' | 'transform') {
  if (!menuCard.value) return
  act({ type, id: menuCard.value.id })
  closeMenu()
}

function counter(delta: number, name = counterName.value) {
  if (menuCard.value && name.trim()) act({ type: 'counter', id: menuCard.value.id, name, delta })
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Alt' && !event.ctrlKey) {
    event.preventDefault()
    alt.value = true
  }
  if (event.key === 'Escape') {
    closeMenu()
    settingsOpen.value = false
    tokenOpen.value = false
    clearSelection()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && canPlay.value &&
      !(event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) {
    event.preventDefault()
    selectAll()
    return
  }
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      (event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return
  const key = event.key.toLowerCase()
  const card = hovered.value
  if (key === 'd') act({ type: 'draw' })
  else if (key === 'u') act({ type: 'untap' })
  else if (key === '0') resetZoom()
  else if (key === 't' && selected.value.size && (!card || selected.value.has(card.id))) tapSelected()
  else if ((key === 'delete' || key === 'backspace') && selected.value.size && (!card || selected.value.has(card.id))) {
    for (const token of selectedCards.value.filter(entry => entry.token)) act({ type: 'delete', id: token.id })
  }
  else if (card?.controller === you.value) {
    if (key === 't' && card.zone === 'battlefield') act({ type: 'tap', id: card.id })
    if ((key === 'delete' || key === 'backspace') && card.token) {
      act({ type: 'delete', id: card.id })
      hoveredId.value = ''
    }
    if (key === 'f' && ['battlefield', 'stack', 'exile'].includes(card.zone)) {
      act({ type: event.shiftKey ? 'transform' : 'flip', id: card.id })
    }
  }
}

function releaseKey(event: KeyboardEvent) {
  if (event.key === 'Alt') alt.value = false
}

function blur() {
  alt.value = false
  stopPan()
}

// The token form opens right above the button that asked for it.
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
    left: Math.max(10, Math.min(bounds.left + bounds.width / 2 - width / 2, window.innerWidth - width - 10)),
    bottom: window.innerHeight - bounds.top + 8,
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

function concede() {
  if (window.confirm('Concede this game?')) act({ type: 'concede' })
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', releaseKey)
  window.addEventListener('blur', blur)
  window.addEventListener('resize', clampCamera)
  window.addEventListener('mousemove', trackPointer, { passive: true })
  window.addEventListener('dragover', trackPointer, { passive: true })
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', releaseKey)
  window.removeEventListener('blur', blur)
  window.removeEventListener('resize', clampCamera)
  window.removeEventListener('mousemove', trackPointer)
  window.removeEventListener('dragover', trackPointer)
})
</script>

<template>
  <main class="commander-table" @click="closeMenu(); settingsOpen = false" @dragend="dragging = undefined">
    <header class="table-bar">
      <NuxtLink to="/play" class="table-bar__back">‹ Play</NuxtLink>
      <h1>Commander Table</h1>

      <div v-if="state" class="table-bar__turn">
        <span class="table-bar__eyebrow">Turn {{ state.turnNumber }}</span>
        <strong>{{ turnPlayer?.name }}</strong>
        <button v-if="!spectating" type="button" class="tbtn--primary" :disabled="!canPlay || state.turn !== you" @click="act({ type: 'pass' })">{{ savingTurn ? 'Saving turn…' : 'Pass turn' }}</button>
      </div>
      <span v-if="spectating" class="table-bar__spectating">Spectating</span>
      <span v-if="state?.spectators" class="table-bar__eyebrow">{{ state.spectators }} watching</span>

      <p v-if="!connected && !finishedGame && !deletedGame" class="table-status" role="status">Connecting to the table…</p>
      <p v-else-if="message && !finishOpen" class="table-status" role="status">{{ message }}</p>
      <span v-else-if="savedTime" class="table-bar__eyebrow">Saved {{ savedTime }}</span>

      <div v-if="state" class="table-bar__tools">
        <button
          type="button" class="stack-toggle" :class="{ 'stack-toggle--open': state.stackOpen, 'stack-toggle--busy': stack.length }"
          :aria-pressed="Boolean(state.stackOpen)" :disabled="!canPlay"
          :title="`${state.stackOpen ? 'Close' : 'Open'} the stack for everyone · drop a card here to put it on the stack`"
          @click.stop="toggleStack" @dragover.prevent @drop.prevent.stop="drop($event, 'stack')"
        >Stack <span>{{ stack.length }}</span></button>
        <button v-if="camera.zoom > 1" type="button" title="Reset zoom (0)" @click="resetZoom">Zoom {{ Math.round(camera.zoom * 100) }}% · Reset</button>
        <details class="table-help" @click.stop>
          <summary>Controls</summary>
          <div class="table-help__body">
            <p><kbd>Alt</kbd> inspect the hovered card</p>
            <p>Wheel to zoom · left-drag the table to pan · <kbd>0</kbd> reset</p>
            <p>Right-drag on empty battlefield to select cards · <kbd>Shift</kbd>/<kbd>Ctrl</kbd>+click adds one · <kbd>Ctrl</kbd>+<kbd>A</kbd> all</p>
            <p>Drag a selected card to move the whole selection · <kbd>Esc</kbd> clear</p>
            <p>Click a graveyard, exile or your library to list it in order</p>
            <p>Click or right-click a card for actions</p>
            <p>Drag cards between zones and seats</p>
            <p>Drag your library to move its top card</p>
            <p><kbd>Del</kbd> delete the hovered token</p>
            <p><kbd>D</kbd> draw · <kbd>U</kbd> untap all</p>
            <p><kbd>T</kbd> tap · <kbd>F</kbd> flip · <kbd>Shift</kbd>+<kbd>F</kbd> transform</p>
            <p><kbd>Shift</kbd>+click life ± to change it by 5</p>
            <p>Click a commander under a life total for +1 damage, right-click for −1</p>
            <p><kbd>Zones</kbd> on a seat folds its piles into a row under the battlefield</p>
          </div>
        </details>
        <div class="table-settings" @click.stop>
          <button type="button" :aria-expanded="settingsOpen" :class="{ 'table-settings__toggle--on': settingsOpen }" @click="settingsOpen = !settingsOpen">
            <span aria-hidden="true">⚙</span>&nbsp;Settings
          </button>
          <div v-if="settingsOpen" class="table-settings__body">
            <GamesPlayTableSettings
              v-model:felt="felt" v-model:showMats="showMats"
              :can-play="canPlay" :seated="!spectating" :turn-number="state.turnNumber"
              :events="state.events ?? []" :playmat="self?.playmat ?? ''" :tap-left="Boolean(self?.tapLeft)"
              @act="act" @playmat="savePlaymat" @tap="saveTapLeft"
            />
          </div>
        </div>
        <button v-if="isAdmin" type="button" :disabled="!connected || savingTurn" @click.stop="openFinishForm">Finish game</button>
        <button v-if="!spectating" type="button" class="tbtn--danger" :disabled="!canPlay" @click="concede">Concede</button>
      </div>
    </header>

    <div v-if="finishedGame" class="table-loading">
      <p>Game recorded as <strong>{{ finishedGame }}</strong>. <NuxtLink to="/gameList">Open game history</NuxtLink></p>
    </div>
    <div v-else-if="deletedGame" class="table-loading">
      <p>An admin deleted this game. No result was recorded. <NuxtLink to="/play">Back to Play</NuxtLink></p>
    </div>
    <div v-else-if="!state" class="table-loading">
      <p>Waiting for the table. Saved games can also be reopened from Play.</p>
    </div>
    <template v-else>
      <div class="table-board">
        <div
          ref="viewport" class="board-viewport" :class="{ 'board-viewport--zoomed': camera.zoom > 1, 'board-viewport--panning': panning }"
          @wheel="zoom" @pointerdown="startPan" @pointermove="movePan" @pointerup="stopPan"
          @pointercancel="stopPan" @lostpointercapture="stopPan" @contextmenu.prevent
        >
          <div class="seat-grid" :style="{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})` }">
            <!-- Upper row first, then the lower one with your own seat. Each seat carries its player's
                 life and commander damage beside the name, so nothing floats over the battlefields. -->
            <template v-for="(row, rowIndex) in [upper, lower]" :key="rowIndex">
              <div v-if="row.length" class="seat-row">
                <GamesPlaySeat
                  v-for="(player, index) in row" :key="player.key" :top="rowIndex === 0" :zones="zoneSide(row, index)" :player="player" :you="you" :cards="cards"
                  :current="state.turn === player.key" :can-play="canPlay" :felt="felt" :playmat="playmatOf(player)" :selected="selected"
                  :compact="compactSeats.includes(player.key)" @compact="setCompact(player, $event)"
                  @menu="openMenu" @hover="hover" @drag="startDrag" @drop="drop" @view="view" @drag-top="startTopDrag"
                >
                  <template #life>
                    <article
                      :aria-label="`Life and commander damage: ${player.name}`"
                      class="life-tile"
                      :class="{
                        'life-tile--current': state.turn === player.key,
                        'life-tile--out': player.conceded,
                        'life-tile--self': player.key === you,
                        'life-tile--dead': danger(player) >= 1,
                      }"
                      :style="{ '--danger': danger(player) }"
                    >
                      <div class="life-tile__life">
                        <button type="button" :aria-label="`Remove life from ${player.name} (Shift: 5)`" :disabled="!canPlay || player.conceded" @click="lifeStep(player, -1, $event)">−</button>
                        <strong>{{ player.life }}</strong>
                        <button type="button" :aria-label="`Add life to ${player.name} (Shift: 5)`" :disabled="!canPlay || player.conceded" @click="lifeStep(player, 1, $event)">+</button>
                      </div>
                      <!-- Every commander at once, the player's own last: its art, and the damage it has dealt this player. -->
                      <ul v-if="threats(player).length" class="life-tile__cmd" :aria-label="`Commander damage taken by ${player.name}`">
                        <li v-for="commander in threats(player)" :key="commander.id">
                          <button
                            type="button" class="cmd-chip"
                            :class="{
                              'cmd-chip--own': commander.ownerKey === player.key,
                              'cmd-chip--hit': (player.damage[commander.id] ?? 0) > 0,
                              'cmd-chip--hot': (player.damage[commander.id] ?? 0) >= 15,
                              'cmd-chip--lethal': (player.damage[commander.id] ?? 0) >= 21,
                            }"
                            :style="artStyle(commander.image)"
                            :title="`${commander.name} (${commander.owner}) dealt ${player.name} ${player.damage[commander.id] ?? 0} commander damage. Click +1, right-click −1.`"
                            :aria-label="`${commander.name} commander damage to ${player.name}: ${player.damage[commander.id] ?? 0}. Click to add one, right-click to remove one.`"
                            :disabled="!canPlay || player.conceded"
                            @click="damageStep(player, commander.id, $event.shiftKey ? -1 : 1)"
                            @contextmenu.prevent="damageStep(player, commander.id, -1)"
                          >
                            <span v-if="!commander.image" class="cmd-chip__initial" aria-hidden="true">{{ commander.name.charAt(0) }}</span>
                            <span class="cmd-chip__value">{{ player.damage[commander.id] ?? 0 }}</span>
                          </button>
                        </li>
                      </ul>
                    </article>
                  </template>
                </GamesPlaySeat>
              </div>
            </template>
          </div>

        </div>

        <!-- Closed by default to leave the board its space; opening or closing it does so for everyone at the table. -->
        <section v-if="state.stackOpen" class="stack-rail" aria-label="Stack" @click.stop @dragover.prevent @drop.prevent.stop="drop($event, 'stack')">
          <header>
            <h2>Stack <span>{{ stack.length }}</span></h2>
            <button type="button" aria-label="Close the stack for everyone" title="Close for everyone" :disabled="!canPlay" @click="toggleStack">✕</button>
          </header>
          <div class="stack-rail__cards">
            <GamesPlayCard
              v-for="card in stack" :key="card.id" :card="card" :movable="card.controller === you && canPlay"
              @click.stop="openMenu(card, $event)" @contextmenu.prevent.stop="openMenu(card, $event)"
              @mouseenter="hover(card)" @mouseleave="hover(null)" @dragstart="startDrag(card, $event)"
            />
            <p v-if="!stack.length" class="stack-rail__empty">Drop spells here</p>
          </div>
          <small v-if="stack.length > 1" class="stack-rail__hint">Top of stack last</small>
        </section>
      </div>

      <section v-if="!spectating" class="hand-dock" aria-label="Your hand" @dragover.prevent @drop.prevent.stop="drop($event, 'hand', you)">
        <div v-if="selectedCards.length" class="selection-bar" role="toolbar" aria-label="Selected cards" @click.stop>
          <strong>{{ selectedCards.length }} selected</strong>
          <button type="button" :disabled="!canPlay" @click="tapSelected()">{{ selectedCards.some(card => !card.tapped) ? 'Tap' : 'Untap' }} · T</button>
          <span class="selection-bar__rule" aria-hidden="true" />
          <button type="button" :disabled="!canPlay" @click="moveSelected('hand')">Hand</button>
          <button type="button" :disabled="!canPlay" @click="moveSelected('graveyard')">Graveyard</button>
          <button type="button" :disabled="!canPlay" @click="moveSelected('exile')">Exile</button>
          <button type="button" :disabled="!canPlay || state.bottomRemaining > 0" @click="moveSelected('library')">Library top</button>
          <button type="button" :disabled="!canPlay" @click="moveSelected('library', { bottom: true })">Library bottom</button>
          <button v-if="selectedCards.every(card => card.commander)" type="button" :disabled="!canPlay" @click="moveSelected('command')">Command zone</button>
          <span class="selection-bar__rule" aria-hidden="true" />
          <button type="button" @click="clearSelection">Clear · Esc</button>
        </div>
        <div class="hand-fan">
          <div v-for="slot in opening ? [] : fan" :key="slot.card.id" class="hand-fan__slot" :style="slot.style">
            <GamesPlayCard
              :card="slot.card" :movable="canPlay"
              @click.stop="openMenu(slot.card, $event)" @contextmenu.prevent.stop="openMenu(slot.card, $event)"
              @mouseenter="hover(slot.card)" @mouseleave="hover(null)" @dragstart="startDrag(slot.card, $event)"
            />
          </div>
          <p v-if="!hand.length" class="hand-fan__empty">Your hand is empty</p>
          <p v-else-if="opening" class="hand-fan__empty">Opening hand</p>
        </div>

        <section
          class="look-zone" :class="{ 'look-zone--active': looking.length }" aria-label="Scry zone"
          @dragover.prevent @drop.prevent.stop="drop($event, 'look', you)"
        >
          <header>
            <h2>{{ lookMode === 'surveil' ? 'Surveil' : lookMode === 'scry' ? 'Scry' : 'Scry zone' }} <span>{{ looking.length }}</span></h2>
            <input v-model.number="peekCount" type="number" min="1" max="100" aria-label="How many cards to scry or surveil">
            <button type="button" :disabled="!canPlay || !self?.libraryCount || state.bottomRemaining > 0" @click="look('scry')">Scry</button>
            <button type="button" :disabled="!canPlay || !self?.libraryCount || state.bottomRemaining > 0" @click="look('surveil')">Surveil</button>
          </header>
          <div class="look-zone__cards">
            <div v-for="card in looking" :key="card.id" class="look-zone__slot">
              <GamesPlayCard
                :card="card" :movable="canPlay"
                @click.stop="openMenu(card, $event)" @contextmenu.prevent.stop="openMenu(card, $event)"
                @mouseenter="hover(card)" @mouseleave="hover(null)" @dragstart="startDrag(card, $event)"
              />
              <div class="look-zone__actions">
                <button type="button" :disabled="!canPlay" @click="placeLooked(card, 'top')">Top</button>
                <button v-if="lookMode !== 'surveil'" type="button" :disabled="!canPlay" @click="placeLooked(card, 'bottom')">Bottom</button>
                <button v-if="lookMode !== 'scry'" type="button" :disabled="!canPlay" @click="placeLooked(card, 'graveyard')">Yard</button>
              </div>
            </div>
            <p v-if="!looking.length" class="look-zone__empty">Scry or surveil to look at the top of your library, or drop cards here</p>
          </div>
          <small v-if="looking.length > 1" class="look-zone__hint">Top card first</small>
        </section>

        <div class="hand-bar">
          <h2>Hand <span>{{ hand.length }}</span></h2>
          <span class="hand-bar__rule" aria-hidden="true" />
          <button type="button" :disabled="!canPlay" @click="act({ type: 'untap' })">Untap all</button>
          <button type="button" :disabled="!canPlay || !self?.libraryCount || state.bottomRemaining > 0" @click="act({ type: 'draw' })">Draw</button>
          <button type="button" :disabled="!canPlay" @click="library ? closePile() : view('library', you)">{{ library ? 'Close library' : 'Search library' }}</button>
          <button type="button" :disabled="!canPlay" @click="act({ type: 'shuffle' })">Shuffle</button>
          <span class="hand-bar__mill">
            <button type="button" :disabled="!canPlay || !self?.libraryCount || state.bottomRemaining > 0" @click="mill">Mill</button>
            <input v-model.number="millCount" type="number" min="1" max="100" aria-label="How many cards to mill">
          </span>
          <button type="button" :disabled="!canPlay" :aria-expanded="tokenOpen" @click.stop="toggleToken">Create token</button>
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
                :card="slot.card" :movable="false"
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

      <aside v-if="pile" class="table-panel pile-panel" :aria-label="pile.title" @click.stop>
        <header>
          <h2>{{ pile.title }} <span>{{ pile.cards.length }}</span></h2>
          <button type="button" @click="closePile">Close</button>
        </header>
        <input v-model="libraryFilter" :aria-label="`Filter ${pile.title.toLowerCase()} by card name`" placeholder="Find a card by name">
        <p class="pile-panel__order">Top card first</p>
        <ol class="pile-cards">
          <li v-for="{ card, position } in pileCards" :key="card.id">
            <GamesPlayCard
              :card="card" :movable="canPlay && card.controller === you"
              @click.stop="openMenu(card, $event)" @contextmenu.prevent.stop="openMenu(card, $event)"
              @mouseenter="hover(card)" @mouseleave="hover(null)" @dragstart="startDrag(card, $event)"
            />
            <span>{{ position }}</span>
          </li>
        </ol>
        <p v-if="!pileCards.length" class="pile-panel__order">No cards</p>
      </aside>

      <form
        v-if="tokenOpen" ref="tokenForm" class="table-panel token-panel"
        :style="{ left: `${tokenPosition.left}px`, bottom: `${tokenPosition.bottom}px` }"
        @submit.prevent="createToken" @click.stop
      >
        <header><h2>Create token</h2><button type="button" @click="tokenOpen = false">Close</button></header>
        <label><span>Name</span><input v-model="tokenName" maxlength="100" required></label>
        <label><span>Power, toughness, or abilities</span><textarea v-model="tokenNote" maxlength="500" rows="2" /></label>
        <button type="submit" class="tbtn--primary">Add to battlefield</button>
      </form>

      <div v-if="marqueeStyle" class="marquee" :style="marqueeStyle" aria-hidden="true" />

      <GamesPlayFinishDialog
        v-if="finishOpen" :players="players" :cards="cards" :connected="connected" :recording="recording" :message="message"
        @cancel="finishOpen = false" @submit="finishGame"
      />

      <TransitionGroup v-if="toasts.length" tag="ol" name="toast" class="table-toasts" aria-live="polite">
        <li v-for="toast in toasts" :key="toast.id" class="table-toast">
          <span class="table-toast__die" aria-hidden="true">◆</span>
          <span><strong>{{ toast.by }}</strong> {{ toast.text }}</span>
        </li>
      </TransitionGroup>

      <aside
        v-if="menuCard" class="table-panel card-menu" aria-label="Card actions"
        :style="{ left: `${menu.x}px`, top: `${menu.y}px` }" @click.stop @contextmenu.prevent
      >
        <header><h2>{{ menuCard.name || 'Face-down card' }}</h2><button type="button" @click="closeMenu">Close</button></header>
        <p v-if="menuCard.note">{{ menuCard.note }}</p>
        <p v-if="menuCard.counters?.length">{{ menuCard.counters.map(formatCounter).join(' · ') }}</p>
        <div v-if="menuCard.commander" class="card-menu__tax">
          <span>Commander tax <strong>+{{ (menuCard.casts ?? 0) * 2 }}</strong> <small>({{ menuCard.casts ?? 0 }} cast{{ menuCard.casts === 1 ? '' : 's' }})</small></span>
          <template v-if="canPlay && menuCard.controller === you">
            <button type="button" aria-label="Remove one commander cast" :disabled="!menuCard.casts" @click="act({ type: 'tax', id: menuCard.id, delta: -1 })">−</button>
            <button type="button" aria-label="Add one commander cast" @click="act({ type: 'tax', id: menuCard.id, delta: 1 })">+</button>
          </template>
        </div>
        <template v-if="canPlay && menuCard.controller === you">
          <div class="card-menu__actions">
            <button v-if="menuCard.zone === 'battlefield'" type="button" @click="cardAction('tap')">{{ menuCard.tapped ? 'Untap' : 'Tap' }} · T</button>
            <button v-if="['battlefield', 'exile', 'stack'].includes(menuCard.zone)" type="button" @click="cardAction('flip')">Flip {{ menuCard.faceDown ? 'up' : 'down' }} · F</button>
            <button v-if="menuCard.backImage && !menuCard.faceDown && ['battlefield', 'stack'].includes(menuCard.zone)" type="button" @click="cardAction('transform')">Transform · Shift+F</button>
            <button v-if="menuCard.token" type="button" class="tbtn--danger" @click="act({ type: 'delete', id: menuCard.id }); closeMenu()">Delete token · Del</button>
          </div>
          <details>
            <summary>Move card</summary>
            <div class="card-menu__actions">
              <button
                v-for="zone in (Object.keys(PLAY_ZONES) as PlayZone[]).filter(zone => zone !== menuCard?.zone && zone !== 'library' && zone !== 'look' && (zone !== 'command' || menuCard?.commander))"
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
            <div class="card-menu__actions">
              <input v-model="counterName" list="counter-types" maxlength="40" aria-label="Other counter name">
              <datalist id="counter-types"><option>Loyalty</option><option>Charge</option><option>Shield</option><option>Stun</option><option>Lore</option><option>Oil</option><option>Poison</option></datalist>
              <button type="button" aria-label="Remove one counter" @click="counter(-1)">−</button>
              <button type="button" aria-label="Add one counter" @click="counter(1)">+</button>
            </div>
          </details>
          <details>
            <summary>Edit note</summary>
            <textarea v-model="note" aria-label="Card note" maxlength="500" rows="2" />
            <button type="button" @click="act({ type: 'note', id: menuCard.id, note }); closeMenu()">Save note</button>
          </details>
        </template>
      </aside>

      <figure v-if="preview" class="card-preview" :style="previewStyle">
        <img v-if="previewImage" :src="previewImage" :alt="preview.name">
        <figcaption v-else>{{ preview.name }}<p>{{ preview.text || fallbackText || preview.note }}</p></figcaption>
      </figure>
    </template>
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
}

// ── Controls ────────────────────────────────────────────────────────────────

.commander-table button:not(.table-card),
.commander-table summary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 28px;
  padding: 4px 12px;
  border: 1px solid rgba($color-accent, 0.28);
  border-radius: $border-radius-md;
  background: linear-gradient(180deg, #17140f, #0b0a08);
  color: $color-text;
  @include ui-label(0.64rem);
  white-space: nowrap;
  cursor: pointer;
  transition: border-color $transition-fast, color $transition-fast, background $transition-fast;

  &:hover:not(:disabled) {
    border-color: $color-accent;
    color: $color-accent-light;
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}

.commander-table button.tbtn--primary {
  @include button-major(0.64rem, 0.16em);
}

.commander-table button.tbtn--danger {
  background: transparent;
  border-color: rgba($color-danger, 0.45);
  color: $color-danger;

  &:hover:not(:disabled) {
    background: rgba($color-danger, 0.12);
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

.table-bar__turn {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  padding-left: $spacing-4;
  border-left: 1px solid rgba($color-accent, 0.25);

  strong {
    font-family: $font-family-ui;
    font-size: 0.95rem;
    font-weight: $font-weight-semibold;
    color: $color-accent-light;
  }
}

.table-bar__tools {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  margin-left: auto;
}

.table-help {
  position: relative;

  summary {
    list-style: none;

    &::-webkit-details-marker { display: none; }
  }
}

.table-help__body {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  display: grid;
  gap: 6px;
  width: max-content;
  padding: $spacing-3 $spacing-4;
  border: 1px solid rgba($color-accent, 0.35);
  background: linear-gradient(180deg, rgba(18, 16, 14, 0.98), rgba(9, 8, 7, 0.98));
  box-shadow: $shadow-lg;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.table-settings {
  position: relative;

  > button span { font-size: 0.9rem; line-height: 1; }
}

.commander-table button.table-settings__toggle--on {
  border-color: $color-accent;
  color: $color-accent-light;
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

.table-settings__body {
  position: absolute;
  z-index: 40;
  top: calc(100% + 8px);
  right: 0;
  padding: $spacing-3 $spacing-4;
  border: 1px solid rgba($color-accent, 0.35);
  background: linear-gradient(180deg, rgba(18, 16, 14, 0.97), rgba(9, 8, 7, 0.97));
  box-shadow: $shadow-lg, inset 0 0 0 3px rgba(9, 8, 7, 0.9), inset 0 0 0 4px rgba($color-accent, 0.1);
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

// ── Board: seats fill everything the top bar and hand leave over ─────────────

.table-board {
  grid-area: 2 / 1;
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-height: 0;
  padding: 6px 6px 0;
}

.board-viewport {
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  touch-action: none;

  &--zoomed { cursor: grab; }
  &--panning { cursor: grabbing; }
}

.seat-grid {
  position: absolute;
  inset: 0;
  transform-origin: 0 0;
  display: grid;
  grid-auto-rows: minmax(0, 1fr);
  gap: 6px;
  min-width: 0;
  min-height: 0;
}

.seat-row {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 6px;
  min-height: 0;
}

// ── Life: one glass strip per seat, beside the player's name ────────────────

.life-tile {
  // --danger (0–1, set inline) blends every gold and smoke tone of the tile towards blood red.
  --danger: 0;
  --heat: calc(var(--danger) * 100%);
  --cool: calc(100% - var(--heat));
  --glow: #{rgba($color-accent, 0)};
  --edge: #{$color-accent};
  --rim: color-mix(in srgb, var(--edge) var(--cool), #ff4a32);
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 6px;
  border: 1px solid transparent;
  cursor: default;
  // A thin edge, brighter at the corners, over dark smoked glass; both run red with --danger.
  background:
    linear-gradient(
      180deg,
      color-mix(in srgb, rgba(22, 19, 16, 0.84) var(--cool), rgba(118, 16, 11, 0.9)),
      color-mix(in srgb, rgba(8, 7, 6, 0.9) var(--cool), rgba(46, 5, 4, 0.94))
    ) padding-box,
    linear-gradient(
      140deg,
      var(--rim),
      color-mix(in srgb, var(--rim) 14%, transparent) 38%,
      color-mix(in srgb, var(--rim) 14%, transparent) 62%,
      var(--rim)
    ) border-box;
  box-shadow:
    0 4px 12px -6px rgba(0, 0, 0, 0.95),
    0 0 calc(10px + var(--danger) * 16px) -4px color-mix(in srgb, var(--glow) var(--cool), rgba(255, 64, 40, 0.8));
  transition: box-shadow $transition-base, opacity $transition-base, filter $transition-base;

  &--current {
    --glow: #{rgba($color-accent, 0.55)};
    --edge: #{$color-accent-light};
  }

  // At 0 life or 21 commander damage the whole tile throbs.
  &--dead { animation: life-throb 1.4s ease-in-out infinite; }

  // Ghost steppers either side of the total (the :not() outranks the page's general button style).
  button:not(.table-card):not(.cmd-chip) {
    min-height: 0;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 50%;
    background: transparent;
    color: $color-text-muted;
    font-size: 1rem;
    letter-spacing: 0;

    &:hover:not(:disabled) {
      border-color: rgba($color-accent, 0.45);
      background: rgba($color-accent, 0.08);
      color: $color-accent-light;
    }
  }
}

.life-tile__life {
  display: flex;
  align-items: center;
  gap: 1px;

  strong {
    min-width: 2.4ch;
    font-family: $font-family-ui;
    font-size: 1.35rem;
    font-weight: $font-weight-bold;
    line-height: 1;
    text-align: center;
    font-variant-numeric: tabular-nums;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, #fff1cf var(--cool), #ffc9b8),
      color-mix(in srgb, $color-accent var(--cool), #f0472f) 70%,
      color-mix(in srgb, $color-accent-dark var(--cool), $color-primary-dark)
    );
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    filter: drop-shadow(0 0 10px color-mix(in srgb, rgba($color-accent, 0.25) var(--cool), rgba(255, 70, 40, 0.5)));
  }
}

// One round chip per opposing commander, its art behind the damage it has dealt.
.life-tile__cmd {
  display: flex;
  gap: 3px;
  margin: 0;
  padding: 0 0 0 6px;
  border-left: 1px solid rgba($color-accent, 0.14);
  list-style: none;
}

.commander-table button.cmd-chip {
  position: relative;
  display: grid;
  place-items: center;
  width: 24px;
  min-height: 0;
  height: 24px;
  padding: 0;
  overflow: hidden;
  border: 1px solid rgba($color-accent, 0.3);
  border-radius: 50%;
  background: #15120f 50% 22% / 185% no-repeat;
  color: $color-text;
  letter-spacing: 0;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.6);
  filter: grayscale(0.85) brightness(0.65);
  transition: filter $transition-fast, border-color $transition-fast, box-shadow $transition-fast, transform $transition-fast;

  // Darkens the art so the number stays legible.
  &::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(circle, rgba(0, 0, 0, 0.75) 30%, rgba(0, 0, 0, 0.25) 75%);
  }

  &:hover:not(:disabled) {
    z-index: 1;
    transform: scale(1.18);
    filter: none;
    border-color: $color-accent;
  }

  &:disabled { opacity: 1; }

  &--hit {
    filter: none;
    border-color: rgba($color-accent, 0.7);
  }

  &--hot {
    border-color: $color-primary-light;
    box-shadow: 0 0 10px -1px rgba($color-primary-light, 0.7);
  }

  &--lethal {
    border-color: #ff6a4d;
    box-shadow: 0 0 0 1px rgba($color-primary, 0.8), 0 0 14px rgba(#ff6a4d, 0.85);
    animation: life-pulse 1.2s ease-in-out infinite;

    .cmd-chip__value { color: #ffb8a6; }
  }
}

.cmd-chip__initial {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: rgba($color-accent, 0.28);
  font-family: $font-family-ornament;
  font-size: 1.2rem;
}

// The player's own commander: rarely hits them, so it stays faded until it does.
.commander-table button.cmd-chip--own:not(.cmd-chip--hit) {
  opacity: 0.45;
  border-style: dashed;

  &:is(:hover, :focus-visible) { opacity: 1; }
}

.cmd-chip__value {
  position: relative;
  font-family: $font-family-ui;
  font-size: 0.78rem;
  font-weight: $font-weight-bold;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 2px #000, 0 0 6px #000;

  .cmd-chip:not(.cmd-chip--hit) & { color: $color-text-muted; }
}

@keyframes life-throb {
  0%, 100% { box-shadow: 0 4px 12px -6px rgba(0, 0, 0, 0.95), 0 0 18px -4px rgba(255, 64, 40, 0.75); }
  50% { box-shadow: 0 4px 12px -6px rgba(0, 0, 0, 0.95), 0 0 28px 0 rgba(255, 64, 40, 0.95); }
}

@keyframes life-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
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
  background: linear-gradient(180deg, rgba(18, 16, 14, 0.97), rgba(9, 8, 7, 0.97));
  border: 1px solid rgba($color-accent, 0.35);
  box-shadow: $shadow-lg, inset 0 0 0 3px rgba(9, 8, 7, 0.9), inset 0 0 0 4px rgba($color-accent, 0.1);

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

// ── Hand: a fan of cards with the controls beneath it ───────────────────────

// The fan sits in the middle column; the scry zone takes the right-hand one.
.hand-dock {
  grid-area: 3 / 1;
  --card-w: clamp(66px, min(6.4vw, 10vh), 118px);
  position: relative;
  z-index: 8;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  grid-template-areas: '. fan look' 'bar bar bar';
  align-items: end;
  column-gap: $spacing-4;
  padding: 4px $spacing-4 6px;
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

.selection-bar__rule {
  flex: none;
  width: 1px;
  height: 18px;
  background: rgba($color-accent, 0.25);
}

.marquee {
  position: fixed;
  z-index: 25;
  border: 1px solid $color-accent-light;
  background: rgba($color-accent, 0.1);
  box-shadow: 0 0 12px rgba($color-accent, 0.35), inset 0 0 18px rgba($color-accent, 0.12);
  pointer-events: none;
}

.hand-fan {
  grid-area: fan;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  height: calc(var(--card-w) * 1.52 + 10px);
  padding: 10px 0 calc(var(--card-w) * 0.12);
}

.hand-fan__slot {
  position: relative;
  margin-inline: calc(var(--card-w) * var(--overlap) * -0.5);
  transform: translateY(calc(var(--card-w) * var(--drop))) rotate(var(--angle));
  transform-origin: 50% 110%;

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

.hand-fan__empty {
  display: grid;
  place-items: center;
  width: calc(var(--card-w) * 2.4);
  height: calc(var(--card-w) * 1.2);
  border: 1px dashed rgba($color-accent, 0.2);
  color: $color-text-muted;
  @include ui-label(0.6rem);
}

// ── Scry zone ───────────────────────────────────────────────────────────────

.look-zone {
  grid-area: look;
  justify-self: end;
  --card-w: calc(clamp(66px, min(6.4vw, 10vh), 118px) * 0.66);
  display: grid;
  gap: 4px;
  max-width: 100%;
  min-width: 0;
  margin-bottom: calc(clamp(66px, min(6.4vw, 10vh), 118px) * 0.12);
  padding: 5px 8px 6px;
  background: linear-gradient(180deg, rgba(16, 14, 12, 0.92), rgba(8, 7, 6, 0.94));
  border: 1px dashed rgba($color-accent, 0.25);
  transition: border-color $transition-base, box-shadow $transition-base;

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
      margin-right: 6px;
      color: $color-accent;
      @include ui-label(0.6rem);
      white-space: nowrap;

      span { color: $color-text-muted; }
    }

    input { width: 3.2rem; padding: 2px 4px; }
  }
}

.look-zone__cards {
  display: flex;
  gap: 6px;
  min-height: calc(var(--card-w) * 1.397 + 22px);
  overflow-x: auto;
  scrollbar-width: thin;
}

.look-zone__slot {
  display: grid;
  justify-items: center;
  gap: 3px;
}

.commander-table .look-zone__actions {
  display: flex;
  gap: 2px;

  button {
    min-height: 0;
    padding: 1px 5px;
    font-size: 0.52rem;
    letter-spacing: 0.06em;
  }
}

.look-zone__empty {
  align-self: center;
  max-width: 15rem;
  color: $color-text-muted;
  font-size: 0.68rem;
  line-height: 1.4;
}

.look-zone__hint {
  color: $color-text-muted;
  font-size: 0.6rem;
}

.hand-bar {
  grid-area: bar;
  justify-self: center;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
  width: 100%;
  max-width: 1100px;
  padding-top: 6px;

  h2 {
    @include ui-label(0.7rem);
    color: $color-accent;

    span { color: $color-text-muted; }
  }
}

.hand-bar__rule {
  flex: 1;
  min-width: 24px;
  @include rule($color-accent, 0.35);
}

// Mill and its count read as one control.
.commander-table .hand-bar__mill {
  display: inline-flex;

  button { border-right: 0; }

  input {
    width: 3.4rem;
    padding: 2px 6px;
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

// ── Floating panels ─────────────────────────────────────────────────────────

.table-panel {
  position: fixed;
  z-index: 30;
  display: grid;
  gap: $spacing-2;
  padding: $spacing-3 $spacing-4;
  background: linear-gradient(180deg, rgba(18, 16, 14, 0.98), rgba(9, 8, 7, 0.98));
  border: 1px solid rgba($color-accent, 0.35);
  box-shadow: $shadow-lg, inset 0 0 0 3px rgba(9, 8, 7, 0.9), inset 0 0 0 4px rgba($color-accent, 0.1);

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
  width: min(420px, calc(100vw - 20px));

  h2 span { color: $color-text-muted; }
}

.pile-panel__order {
  color: $color-text-muted;
  @include ui-label(0.55rem);
}

.pile-cards {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 6px;
  max-height: 58vh;
  padding: 2px;
  overflow: auto;
  list-style: none;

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

// Placed above the Create token button by inline left/bottom.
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

.card-menu {
  z-index: 35;
  width: min(276px, calc(100vw - 16px));
  max-height: min(360px, calc(100vh - 16px));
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

  summary {
    justify-content: flex-start;
    width: 100%;
    border-color: transparent;
    background: transparent;
    color: $color-text-muted;
  }

  details[open] > summary {
    margin-bottom: 6px;
    color: $color-accent;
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
