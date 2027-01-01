<script setup lang="ts">
import { MANA_TYPES, PLAY_ZONES, boxOnArea, canHandle, clearOfBox, isLandCard, landMana, landOrder, landSlots, type CardToken, type ManaType, type FieldBox, type PlayZone, type TableArea, type TableCard, type TableFelt, type TableLine, type TablePlayer } from '~/utils/play'
import { linePath } from '~/utils/tableLines'
import { manaSymbolUrl } from '~/utils/cardpool'

const { displayName } = usePlayerNames()

const props = defineProps<{
  player: TablePlayer
  you: string
  cards: TableCard[]
  current: boolean
  // Seats in the upper row keep their name plate on the outer (top) edge.
  top?: boolean
  // Your own seat: your hand is in the dock below the board, so no backs lie beside the piles.
  handInDock?: boolean
  // Seats across the table: their battlefield is turned to face yours, so their front row is nearest you.
  mirrored?: boolean
  // The viewer's choice: this seat's cards face their owner, upside down from where you sit, as in paper.
  turned?: boolean
  // Which edge of the seat holds the graveyard, exile, library and command zone.
  zones?: 'left' | 'right'
  canPlay: boolean
  // The viewer's own choice of battlefield cloth, and the seat's playing mat if it is shown.
  felt?: TableFelt
  // Alone in a row narrower than the table: its cloth reaches this far out on either side (table
  // pixels), and a dashed line marks the seat instead of its frame.
  spread?: number
  playmat?: string
  // Battlefield cards picked with the selection rectangle or Ctrl-click.
  selected?: ReadonlySet<string>
  // Creatures declared as attacking: card id → the player they attack. Those attacking you glow stronger.
  attacks?: Record<string, string>
  // Labelled rectangles this player drew on their battlefield.
  areas?: TableArea[]
  // The area whose edit form is open: its edges and corners can be dragged to resize it.
  editingArea?: string
  // Pencil lines on this battlefield, whoever drew them: over the areas, under the cards.
  lines?: TableLine[]
  // The card being dragged right now, dimmed where it was picked up.
  draggingId?: string
  // Cards another player is dragging: dimmed the same way while their cursor carries them.
  lifted?: ReadonlySet<string>
  // Cards that move to where they were just dropped instead of gliding there: everyone
  // already watched them travel under a cursor.
  still?: ReadonlySet<string>
  tokensOf?: (card: TableCard) => CardToken[]
  // Room below the row of lands, in percent of the play area's height: on your own seat it
  // clears your hand, which reaches up into your battlefield.
  landBottom?: number
  // Your own seat: permanents that trigger at the beginning of a step or phase of your turn,
  // under a title like "Upkeep trigger?". The battlefield flashes the reminder while it is set.
  triggers?: { title: string, lines: string[] }
  // The player's colour (their pointer's): the frame and its flame while they are on turn.
  color?: string
}>()
const emit = defineEmits<{
  menu: [card: TableCard, event: MouseEvent]
  hover: [card: TableCard | null]
  drag: [card: TableCard, event: DragEvent]
  drop: [event: DragEvent, zone: PlayZone, player: string]
  view: [zone: 'graveyard' | 'exile' | 'library', player: string]
  dragTop: [event: DragEvent]
  // Right-clicking your own library: shuffle, scry, surveil, search for a basic land.
  libraryMenu: [event: MouseEvent]
  token: [card: TableCard, token: CardToken]
  // A counter chip clicked on a battlefield card: name and how many more (or fewer).
  counter: [card: TableCard, name: string, delta: number]
  // The transform button on a double-faced battlefield card.
  transform: [card: TableCard]
  areaEdit: [area: TableArea]
  areaDelete: [id: string]
  // A move, or with w and h a resize (an edge or corner dragged while the area is edited).
  areaMove: [id: string, x: number, y: number, w?: number, h?: number]
  selectPile: [zone: PlayZone]
  // Holding the left button on a battlefield card: select the stack it lies in.
  selectStack: [card: TableCard]
  // Right-clicking another player's portrait or name.
  playerMenu: [player: TablePlayer, event: MouseEvent]
  // A mana symbol clicked: that mana of the land is spent, or no longer.
  mana: [card: TableCard, unit: number]
  // One of the mana buttons over your life row: a mana of that type joins your pool.
  addMana: [type: ManaType]
  // Mana you added by hand: clicked, spent or not; right-clicked, taken away.
  extraMana: [id: string, remove: boolean]
}>()

// Holding the left button on your graveyard or exile selects the whole pile, to move it at once.
const HOLD_MS = 450
const holding = ref<PlayZone>()
let holdTimer: ReturnType<typeof setTimeout> | undefined
// The click that ends a hold opens no card menu.
let held = false
const holdable = (zone: PlayZone) => mine.value && props.canPlay && (zone === 'graveyard' || zone === 'exile')
function startHold(event: PointerEvent, zone: PlayZone) {
  if (event.button !== 0 || !holdable(zone)) return
  cancelHold()
  held = false
  holding.value = zone
  holdTimer = setTimeout(() => {
    holding.value = undefined
    held = true
    emit('selectPile', zone)
  }, HOLD_MS)
}
function cancelHold() {
  clearTimeout(holdTimer)
  holding.value = undefined
  holdingCard.value = undefined
}
// The same on a battlefield card you can move: the cards stacked with it are selected, and
// dragging any of them then moves the whole stack. Moving off before then is a plain drag.
const holdingCard = ref<string>()
function startCardHold(event: PointerEvent, card: TableCard) {
  if (event.button !== 0 || !props.canPlay || !canHandle(card, props.you) || event.shiftKey || event.ctrlKey || event.metaKey) return
  cancelHold()
  held = false
  holdingCard.value = card.id
  holdTimer = setTimeout(() => {
    holdingCard.value = undefined
    held = true
    emit('selectStack', card)
  }, HOLD_MS)
}
// A click on a battlefield card opens its menu, unless it ended a hold.
function clickFieldCard(card: TableCard, event: MouseEvent) {
  if (held) {
    held = false
    return
  }
  emit('menu', card, event)
}
// A click on a graveyard, yours or anyone's, opens the whole graveyard; right-click still gives
// the top card's menu. Exile and the command zone open the card's menu.
function clickPileCard(card: TableCard, event: MouseEvent, zone: PlayZone) {
  if (held) {
    held = false
    return
  }
  if (zone === 'graveyard') emit('view', zone, props.player.key)
  else emit('menu', card, event)
}
onBeforeUnmount(cancelHold)

// A mat that does not load leaves the felt showing instead of a broken image.
const matFailed = ref(false)
watch(() => props.playmat, () => { matFailed.value = false })

const mine = computed(() => props.player.key === props.you)
// The backs of this player's hand and library show their sleeve, if they put one on.
const sleeveOf = useSleeveOf()
const sleeve = computed(() => sleeveOf(props.player.key))
const field = computed(() => props.cards.filter(card => card.zone === 'battlefield' && card.controller === props.player.key))
// The cards this player holds up for the table (their highlight zone), in the order they came.
const shown = computed(() => props.cards.filter(card => card.zone === 'highlight' && card.controller === props.player.key))
// A card let go on the cards you hold up joins them; on someone else's it lands on their
// battlefield, as anywhere else on it.
function dropOnShown(event: DragEvent) {
  if (!mine.value) return
  event.preventDefault()
  event.stopPropagation()
  emit('drop', event, 'highlight', props.player.key)
}
const ZONE_ORDER = ['command', 'graveyard', 'exile'] as const
// Short enough for the narrow zone column.
const SHORT: Record<PlayZone, string> = { ...PLAY_ZONES, command: 'Command' }
// The mana of this player's tapped lands, beside the portrait: one symbol for each mana, sorted
// by type (W U B R G, then colourless); a land that makes one of several types shows them in a
// row, above the single symbols; its name shows on hover. Mana the player added by hand (extra)
// sorts in with the lands' single symbols, ringed so it tells apart.
type ManaEntry = { key: string, types: ManaType[], used: boolean } & (
  { card: TableCard, unit: number, extra?: undefined } | { card?: undefined, unit?: undefined, extra: string }
)
const manaPool = computed(() => {
  const deckColors = [...new Set(props.cards
    .filter(card => card.commander && card.owner === props.player.key)
    .flatMap(card => card.colorIdentity ?? []))]
  const entries = field.value
    .filter(card => card.mana && card.tapped && isLandCard(card))
    .flatMap(card => landMana(card, deckColors).map((types, unit): ManaEntry => ({
      key: `${card.id}:${unit}`, card, unit, types, used: card.mana!.used.includes(unit),
    })))
  const extra = (props.player.extraMana ?? []).map((mana): ManaEntry => ({
    key: `extra:${mana.id}`, extra: mana.id, types: [mana.type], used: Boolean(mana.used),
  }))
  const rank = (entry: ManaEntry) => MANA_TYPES.indexOf(entry.types[0]!)
  // Stable sort: within a type, the lands' mana first, then what was added, in the order added.
  const single = [...entries.filter(entry => entry.types.length === 1), ...extra].sort((a, b) => rank(a) - rank(b))
  const choice = entries.filter(entry => entry.types.length > 1)
    .sort((a, b) => a.types.length - b.types.length || a.types.join('').localeCompare(b.types.join('')) || (a.card?.name ?? '').localeCompare(b.card?.name ?? ''))
  return [...single, ...choice]
})
// Only the land's controller (or owner) spends its mana; mana added by hand, only the player who added it.
const spendsMana = (entry: ManaEntry) => props.canPlay && (entry.card ? canHandle(entry.card, props.you) : mine.value)
function manaTitle(entry: ManaEntry) {
  if (!entry.card) {
    if (!spendsMana(entry)) return entry.used ? 'Added mana · spent' : 'Added mana'
    return `Added mana · ${entry.used ? 'spent: click to take it back' : 'click when you spend it'} · right-click to remove`
  }
  const name = entry.card.name ?? 'Land'
  if (!spendsMana(entry)) return entry.used ? `${name} · spent` : name
  return entry.used ? `${name} · spent: click to take it back` : `${name} · click when you spend it`
}
function clickMana(entry: ManaEntry) {
  if (!spendsMana(entry)) return
  if (entry.card) emit('mana', entry.card, entry.unit)
  else emit('extraMana', entry.extra, false)
}
function removeMana(entry: ManaEntry) {
  if (entry.extra && spendsMana(entry)) emit('extraMana', entry.extra, true)
}
// The buttons over your own life row that add mana to your pool by hand.
const MANA_NAMES: Record<ManaType, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colourless' }
const addsMana = computed(() => mine.value && props.canPlay && !props.player.conceded)

const piles = computed(() => ZONE_ORDER.map((zone) => {
  const cards = props.cards.filter(card => card.zone === zone && card.owner === props.player.key).reverse()
  // A pile shows only its newest card; the count and the list still cover the whole pile.
  return { zone, cards, shown: cards.slice(0, 1) }
}))
// Commander names with their current tax, when the commander card is visible to you.
const commanderLine = computed(() => props.player.commanders.map((commander) => {
  const card = props.cards.find(entry => entry.commander && entry.owner === props.player.key && entry.name === commander.name)
  return card?.casts ? `${commander.name} (tax +${card.casts * 2})` : commander.name
}).join(' / '))

// The card backs fan along a shallow arc, like your own hand: up to ten backs, wider and
// steeper the more cards are held.
const handBacks = computed(() => {
  const count = Math.min(props.player.handCount, 10)
  const spread = Math.min(24, count * 3)
  return Array.from({ length: count }, (_, index) => {
    const t = count > 1 ? (index - (count - 1) / 2) / ((count - 1) / 2) : 0
    return {
      '--angle': `${(t * spread).toFixed(2)}deg`,
      '--drop': `${(t * t * spread * 0.3).toFixed(2)}px`,
    }
  })
})

// Positions are percentages of the play area. A mirrored seat measures from the bottom edge
// instead of the top, so the card nearest its owner is nearest you.
const edge = computed(() => props.mirrored ? 'bottom' : 'top')
// Where a card lies when it has no place of its own yet.
const fallbackPlace = (card: TableCard, index: number) => ({ x: card.x ?? (index % 6) * 15, y: card.y ?? Math.min(58, Math.floor(index / 6) * 29) })
// Cards on each other always leave every card's top showing: the lower a card lies (as its owner
// sees it), the higher it is drawn, and of two at the same height the one further right. So a
// pile shows each name whatever order the cards came in. Lands in the automatic row lie
// above the rest, left to right; hovering any card still brings it to the front.
const fieldDepth = computed(() => {
  const loose = field.value.flatMap((card, index) => landSpots.value.has(card.id) ? [] : [{ card, ...fallbackPlace(card, index) }])
  loose.sort((a, b) => Math.round(a.y * 4) - Math.round(b.y * 4) || a.x - b.x)
  return new Map(loose.map((entry, index) => [entry.card.id, index + 1]))
})
function cardStyle(card: TableCard, index: number) {
  const spot = landSpots.value.get(card.id)
  const place = spot ?? fallbackPlace(card, index)
  // Nothing lies over or under the life tile, wherever it was put: a card that would is shown
  // just clear of it. The tile's corner differs from seat to seat, so this also covers cards
  // someone else placed while the tile was elsewhere on their screen.
  const size = cardSize.value
  const { x, y } = size ? clearOfBox(place, size, lifeBox.value, card.tapped) : place
  return { left: `${x}%`, [edge.value]: `${y}%`, '--card-z': spot ? fieldDepth.value.size + spot.z : fieldDepth.value.get(card.id) }
}

// ── Labelled areas: the owner drags one by its label to move it ─────────────
// While its edit form is open, its edges and corners also resize it.

type AreaRect = { x: number, y: number, w: number, h: number }
// Which sides a handle moves: x0/x1 the left and right edge, y0/y1 the edge at y and the one at
// y + h (on a mirrored seat y is measured from the bottom, so y0 is the lower edge on screen).
type AreaSides = { x0?: boolean, x1?: boolean, y0?: boolean, y1?: boolean }
const AREA_HANDLES: { name: string, sides: AreaSides }[] = [
  { name: 'n', sides: { y0: true } }, { name: 's', sides: { y1: true } },
  { name: 'w', sides: { x0: true } }, { name: 'e', sides: { x1: true } },
  { name: 'nw', sides: { y0: true, x0: true } }, { name: 'ne', sides: { y0: true, x1: true } },
  { name: 'sw', sides: { y1: true, x0: true } }, { name: 'se', sides: { y1: true, x1: true } },
]
const AREA_MIN = 2

const area = ref<HTMLElement>()
// sides: set when an edge or corner is dragged (a resize), else the label is (a move).
const areaDrag = ref<{ id: string, x0: number, y0: number, dx: number, dy: number, pointer: number, sides?: AreaSides }>()
// A dropped area stays where it was let go until the table confirms it, instead of jumping back
// to its old place and size for a moment.
const placed = ref<Record<string, AreaRect>>({})
const near = (a: number, b: number) => Math.abs(a - b) < 0.05
watch(() => props.areas, (areas) => {
  for (const [id, spot] of Object.entries(placed.value)) {
    const entry = areas?.find(item => item.id === id)
    if (!entry || (near(entry.x, spot.x) && near(entry.y, spot.y) && near(entry.w, spot.w) && near(entry.h, spot.h))) {
      const { [id]: _, ...rest } = placed.value
      placed.value = rest
    }
  }
})
// Where an area lies right now: dragged, just dropped, or as the table has it.
function areaRect(entry: TableArea): AreaRect {
  const start = placed.value[entry.id] ?? { x: entry.x, y: entry.y, w: entry.w, h: entry.h }
  const drag = areaDrag.value?.id === entry.id ? areaDrag.value : undefined
  if (!drag) return start
  if (!drag.sides) return { ...start, x: start.x + drag.dx, y: start.y + drag.dy }
  let { x, y, w, h } = start
  const { sides } = drag
  if (sides.x0) {
    const left = Math.min(x + w - AREA_MIN, Math.max(0, x + drag.dx))
    w += x - left
    x = left
  }
  if (sides.x1) w = Math.min(100 - x, Math.max(AREA_MIN, w + drag.dx))
  if (sides.y0) {
    const top = Math.min(y + h - AREA_MIN, Math.max(0, y + drag.dy))
    h += y - top
    y = top
  }
  if (sides.y1) h = Math.min(100 - y, Math.max(AREA_MIN, h + drag.dy))
  return { x, y, w, h }
}
function areaStyle(entry: TableArea) {
  const { x, y, w, h } = areaRect(entry)
  return { left: `${x}%`, [edge.value]: `${y}%`, width: `${w}%`, height: `${h}%` }
}
function startAreaDrag(entry: TableArea, event: PointerEvent, sides?: AreaSides) {
  if (event.button !== 0 || !mine.value || !props.canPlay) return
  event.stopPropagation()
  event.preventDefault()
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  areaDrag.value = { id: entry.id, x0: event.clientX, y0: event.clientY, dx: 0, dy: 0, pointer: event.pointerId, sides }
}
function moveAreaDrag(entry: TableArea, event: PointerEvent) {
  const drag = areaDrag.value
  const bounds = area.value?.getBoundingClientRect()
  if (drag?.pointer !== event.pointerId || !bounds?.width) return
  const dx = (event.clientX - drag.x0) / bounds.width * 100
  const dy = (event.clientY - drag.y0) / bounds.height * 100 * (props.mirrored ? -1 : 1)
  if (drag.sides) {
    // areaRect keeps a resize inside the play area and at least AREA_MIN each way.
    drag.dx = dx
    drag.dy = dy
    return
  }
  const start = placed.value[entry.id] ?? entry
  drag.dx = Math.min(100 - start.w - start.x, Math.max(-start.x, dx))
  drag.dy = Math.min(100 - start.h - start.y, Math.max(-start.y, dy))
}
function endAreaDrag(entry: TableArea, event: PointerEvent) {
  const drag = areaDrag.value
  if (drag?.pointer !== event.pointerId) return
  const round = (value: number) => Math.round(value * 100) / 100
  const rect = areaRect(entry)
  areaDrag.value = undefined
  if (Math.abs(drag.dx) + Math.abs(drag.dy) <= 0.5) return
  const spot = { x: round(rect.x), y: round(rect.y), w: round(rect.w), h: round(rect.h) }
  placed.value = { ...placed.value, [entry.id]: spot }
  if (drag.sides) emit('areaMove', entry.id, spot.x, spot.y, spot.w, spot.h)
  else emit('areaMove', entry.id, spot.x, spot.y)
  // Refused or never answered: give the area back its saved place and size.
  setTimeout(() => {
    if (placed.value[entry.id] !== spot) return
    const { [entry.id]: _, ...rest } = placed.value
    placed.value = rest
  }, 3000)
}

// ── Lands in a row, unless the player places them by hand ───────────────────

// A card's size in percent of the play area, measured: it scales with the area.
const cardSize = ref<{ w: number, h: number }>()
// Where the life tile lies on the play area, in percent like a card's place.
const life = ref<HTMLElement>()
const lifeBox = ref<FieldBox>()
// The play area's size in table pixels: pencil lines are drawn in them, so their width is the
// same on every battlefield.
const areaSize = ref({ w: 1200, h: 660 })
function measureCard() {
  const probe = area.value?.querySelector<HTMLElement>('.seat__probe')
  const width = area.value?.offsetWidth
  const height = area.value?.offsetHeight
  if (width && height && (width !== areaSize.value.w || height !== areaSize.value.h)) areaSize.value = { w: width, h: height }
  cardSize.value = probe && width && height ? { w: probe.offsetWidth / width * 100, h: probe.offsetHeight / height * 100 } : undefined
  const box = life.value && area.value && boxOnArea(life.value.getBoundingClientRect(), area.value.getBoundingClientRect(), Boolean(props.mirrored))
  const old = lifeBox.value
  // Rounded, so a redraw that moves nothing leaves the cards be.
  const next = box ? { x0: Math.round(box.x0 * 10) / 10, y0: Math.round(box.y0 * 10) / 10, x1: Math.round(box.x1 * 10) / 10, y1: Math.round(box.y1 * 10) / 10 } : undefined
  if (JSON.stringify(next) !== JSON.stringify(old)) lifeBox.value = next
}
let resizer: ResizeObserver | undefined
onMounted(() => {
  measureCard()
  resizer = new ResizeObserver(measureCard)
  if (area.value) resizer.observe(area.value)
  if (life.value) resizer.observe(life.value)
})
// The tile comes and goes with the slot, and moves when the seat changes place.
watch(life, (element, before) => {
  if (before) resizer?.unobserve(before)
  if (element) resizer?.observe(element)
  measureCard()
})
watch(() => props.mirrored, () => nextTick(measureCard))
onBeforeUnmount(() => resizer?.disconnect())

// Each land's place in the row; the one further right lies on top.
const landSpots = computed(() => {
  const size = cardSize.value
  if (props.player.manualLands || !size) return new Map<string, { x: number, y: number, z: number }>()
  const lands = landOrder(field.value.filter(isLandCard))
  const slots = landSlots(lands.length, size.w, size.h, props.landBottom)
  return new Map(lands.map((card, index) => [card.id, { ...slots[index]!, z: index + 1 }]))
})

// ── Life changes: the battlefield flashes, for everyone ─────────────────────

// Red for life lost, green for life gained, with the new total large in the middle for a
// second. Every change restarts it, so a run of hits keeps showing the latest total.
// 0 at full health, 1 at death, as the life row's tile reckons it (components/games/PlayLifeTile):
// the portrait's rim turns red with it.
const danger = computed(() => {
  const life = Math.min(1, Math.max(0, 1 - props.player.life / 40))
  const damage = Math.max(0, ...Object.values(props.player.damage ?? {}).map(dealt => Math.min(1, (dealt ?? 0) / 21)))
  const worst = Math.max(life, damage)
  return Number((worst * worst).toFixed(3))
})

const lifeFlash = ref<{ id: number, gain: boolean, life: number }>()
let lifeFlashTimer: ReturnType<typeof setTimeout> | undefined
let lifeFlashes = 0
watch(() => props.player.life, (life, before) => {
  if (before === undefined || life === before) return
  clearTimeout(lifeFlashTimer)
  lifeFlash.value = { id: ++lifeFlashes, gain: life > before, life }
  lifeFlashTimer = setTimeout(() => { lifeFlash.value = undefined }, 1100)
})
onBeforeUnmount(() => clearTimeout(lifeFlashTimer))

// ── Shuffles: everyone sees the library riffle ──────────────────────────────

const shuffling = ref(false)
let shuffleTimer: ReturnType<typeof setTimeout> | undefined
watch(() => props.player.shuffles, (now, before) => {
  if (before === undefined || now === before) return
  shuffling.value = false
  clearTimeout(shuffleTimer)
  // Restart the animation even when shuffles come in quick succession.
  requestAnimationFrame(() => {
    shuffling.value = true
    shuffleTimer = setTimeout(() => { shuffling.value = false }, 1300)
  })
})
onBeforeUnmount(() => clearTimeout(shuffleTimer))
</script>

<template>
  <section
    class="seat" :data-seat="player.key"
    :class="{ 'seat--top': top, 'seat--zones-left': zones === 'left', 'seat--current': current, 'seat--out': player.conceded, 'seat--offline': player.online === false && !player.conceded, 'seat--self': mine, 'seat--blue': felt === 'blue', 'seat--slate': felt === 'slate', 'seat--ember': felt === 'ember', 'seat--lone': Boolean(spread) }"
    :style="{ ...(spread ? { '--spread': `${spread}px` } : {}), ...(color ? { '--seat-color': color } : {}) }"
  >
    <span v-if="spread" class="seat__outline" aria-hidden="true" />
    <!-- The cloth (or mat) lies under the battlefield and the zone column alike, so the piles sit
         on the table; only the battlefield takes cards dropped on it. -->
    <div class="seat__felt" aria-hidden="true">
      <span v-if="playmat && !matFailed" class="seat__mat">
        <img :src="playmat" alt="" referrerpolicy="no-referrer" draggable="false" @error="matFailed = true">
      </span>
    </div>

    <div
      class="seat__field" :class="{ 'seat__field--mat': playmat && !matFailed }"
      @dragover.prevent @drop.prevent.stop="emit('drop', $event, 'battlefield', player.key)"
    >
      <span class="seat__mark" aria-hidden="true">{{ displayName(player.name) }}</span>
      <!-- A player whose table is closed: large across their battlefield, over the cards, for
           everyone to see. It never catches the pointer. -->
      <p v-if="player.online === false && !player.conceded" class="seat__away" role="status">
        <strong>Disconnected</strong>
        <small>{{ displayName(player.name) }}'s table is closed · they can rejoin from Play</small>
      </p>
      <!-- Every battlefield has the same fixed size on the table, so a layout reads the same at
           every seat and on every screen. -->
      <div ref="area" class="seat__area" :class="{ 'seat__area--mirrored': mirrored }">
        <i class="seat__probe" aria-hidden="true" />
        <div
          v-for="entry in areas" :key="entry.id" class="node-area" :data-area-id="entry.id"
          :class="{ 'node-area--moving': areaDrag?.id === entry.id, 'node-area--editing': editingArea === entry.id && mine && canPlay }"
          :style="areaStyle(entry)"
        >
          <template v-if="editingArea === entry.id && mine && canPlay">
            <span
              v-for="handle in AREA_HANDLES" :key="handle.name" class="node-area__handle" :class="`node-area__handle--${handle.name}`"
              aria-hidden="true" title="Drag to resize"
              @pointerdown="startAreaDrag(entry, $event, handle.sides)" @pointermove="moveAreaDrag(entry, $event)"
              @pointerup="endAreaDrag(entry, $event)" @pointercancel="areaDrag = undefined"
            />
          </template>
          <span
            class="node-area__label" :class="{ 'node-area__label--mine': mine && canPlay }"
            :title="mine && canPlay ? 'Drag to move · double-click to edit' : undefined"
            @pointerdown="startAreaDrag(entry, $event)" @pointermove="moveAreaDrag(entry, $event)"
            @pointerup="endAreaDrag(entry, $event)" @pointercancel="areaDrag = undefined"
            @dblclick.stop="mine && canPlay && emit('areaEdit', entry)"
          >{{ entry.text || 'Area' }}</span>
          <span v-if="mine && canPlay" class="node-area__tools">
            <button type="button" aria-label="Edit the area's text" title="Edit" @click.stop="emit('areaEdit', entry)">✎</button>
            <button type="button" aria-label="Remove the area" title="Remove" @click.stop="emit('areaDelete', entry.id)">×</button>
          </span>
        </div>
        <!-- Pencil lines: after the areas and before the cards, so they lie between the two. -->
        <svg v-if="lines?.length" class="seat__lines" :viewBox="`0 0 ${areaSize.w} ${areaSize.h}`" aria-hidden="true">
          <path
            v-for="line in lines" :key="line.id" :d="linePath(line.points, areaSize.w, areaSize.h)"
            :stroke="line.color" :stroke-width="line.width"
          />
        </svg>
        <div
          v-for="(card, index) in field"
          :key="card.id"
          class="seat__card" :data-card-id="card.id"
          :class="{ 'seat__card--selected': selected?.has(card.id), 'seat__card--attacking': Boolean(attacks?.[card.id]), 'seat__card--attacking-you': Boolean(you) && attacks?.[card.id] === you, 'seat__card--holding': holdingCard === card.id, 'seat__card--dragging': draggingId === card.id || lifted?.has(card.id), 'seat__card--still': still?.has(card.id) }"
          :style="cardStyle(card, index)"
        >
          <GamesPlayCard
            :card="card" :movable="canHandle(card, you)" :tap-left="player.tapLeft" :turned="turned"
            :tokens="canPlay && canHandle(card, you) ? tokensOf?.(card) : undefined" :transformable="canPlay && canHandle(card, you)"
            @contextmenu.prevent.stop="emit('menu', card, $event)" @click.stop="clickFieldCard(card, $event)"
            @mouseenter="emit('hover', card)" @mouseleave="emit('hover', null); cancelHold()"
            @pointerdown="startCardHold($event, card)" @pointerup="cancelHold" @pointercancel="cancelHold"
            @dragstart="cancelHold(); emit('drag', card, $event)" @token="emit('token', card, $event)"
            @counter="(name, delta) => emit('counter', card, name, delta)" @transform="emit('transform', card)"
          />
        </div>
      </div>
      <!-- The highlight zone: cards this player holds up for the whole table, large and floating
           over the middle of their battlefield, above every card on it. Always upright, whoever
           looks. Those who can handle one drag it anywhere; H puts it back where it was. -->
      <div
        v-if="shown.length" class="seat__show" :style="{ '--show-count': shown.length }"
        :aria-label="`Cards ${displayName(player.name)} is showing`" @dragover.prevent @drop="dropOnShown"
      >
        <GamesPlayCard
          v-for="card in shown" :key="card.id" :card="card" :movable="canHandle(card, you)"
          :class="{ 'table-card--dragging': draggingId === card.id || lifted?.has(card.id) }"
          @contextmenu.prevent.stop="emit('menu', card, $event)" @click.stop="emit('menu', card, $event)"
          @mouseenter="emit('hover', card)" @mouseleave="emit('hover', null)"
          @dragstart="emit('drag', card, $event)"
        />
      </div>
      <div
        v-if="lifeFlash" :key="lifeFlash.id" class="seat__flash" :class="lifeFlash.gain ? 'seat__flash--gain' : 'seat__flash--loss'"
        aria-hidden="true"
      >
        <strong>{{ lifeFlash.life }}</strong>
      </div>
      <Transition name="seat-upkeep">
        <div v-if="triggers?.lines.length" class="seat__upkeep" role="alert">
          <strong>{{ triggers.title }}</strong>
          <span v-for="line in triggers.lines" :key="line">{{ line }}</span>
        </div>
      </Transition>
    </div>

    <!-- Who sits here, at the seat's outer corner (the piles' side): a large portrait centred on
         the table's corner, and beside it outside the table life with commander damage in one row
         along the table's edge, the name beyond it. -->
    <div
      class="seat__plate" :class="{ 'seat__plate--across': top, 'seat__plate--left': zones === 'left', 'seat__plate--current': current }"
      @click.stop
    >
      <div
        class="seat__crest" :style="{ '--danger': danger }" :title="mine ? commanderLine : `${commanderLine}\nRight-click to chat with ${displayName(player.name)} or aim an emote at them`"
        @contextmenu.prevent.stop="!mine && emit('playerMenu', player, $event)"
      >
        <PlayersPlayerPortrait
          class="seat__portrait" :data-emote-anchor="player.key" :name="player.name" :size="136" alt=""
          :tone="current ? 'gold' : 'default'" :muted="player.conceded || player.online === false"
        />
        <i v-if="lifeFlash" :key="lifeFlash.id" class="seat__crest-flash" :class="lifeFlash.gain ? 'seat__crest-flash--gain' : 'seat__crest-flash--loss'" aria-hidden="true" />
      </div>
      <div class="seat__who" :class="{ 'seat__who--sealed': player.lifeLocked }">
        <div
          class="seat__player" :title="mine ? commanderLine : `${commanderLine}\nRight-click to chat with ${displayName(player.name)} or aim an emote at them`"
          @contextmenu.prevent.stop="!mine && emit('playerMenu', player, $event)"
        >
          <h2>{{ displayName(player.name) }}</h2>
          <span v-if="player.conceded" class="seat__tag">Conceded</span>
          <span v-else-if="current" class="seat__tag seat__tag--turn">On turn</span>
        </div>
        <slot name="life" />
        <!-- Your own seat: one small button per type over the life row, each adding a mana of
             that type to your pool beside the portrait until the turn passes. -->
        <div v-if="addsMana" class="seat__add-mana" role="group" aria-label="Add mana to your pool">
          <button
            v-for="type in MANA_TYPES" :key="type" type="button" class="seat__add-mana-button"
            :title="`Add one ${MANA_NAMES[type]} mana`" :aria-label="`Add one ${MANA_NAMES[type]} mana`"
            @click.stop="emit('addMana', type)"
          >
            <img :src="manaSymbolUrl(type)" alt="" draggable="false" />
          </button>
        </div>
      </div>
      <!-- The mana of the tapped lands, on the portrait's axis in the table's rim, growing away
           from it along the zone column. -->
      <div v-if="manaPool.length" class="seat__mana">
        <component
          :is="spendsMana(entry) ? 'button' : 'span'" v-for="entry in manaPool" :key="entry.key"
          :type="spendsMana(entry) ? 'button' : undefined"
          class="seat__mana-entry" :class="{ 'seat__mana-entry--used': entry.used, 'seat__mana-entry--choice': entry.types.length > 1, 'seat__mana-entry--extra': entry.extra }"
          :title="manaTitle(entry)" :aria-pressed="spendsMana(entry) ? entry.used : undefined"
          @click.stop="clickMana(entry)" @contextmenu.prevent.stop="removeMana(entry)"
          @mouseenter="entry.card && emit('hover', entry.card)" @mouseleave="entry.card && emit('hover', null)"
        >
          <img v-for="type in entry.types" :key="type" :src="manaSymbolUrl(type)" :alt="type" draggable="false" />
        </component>
      </div>
    </div>

    <!-- Their hand, held at their edge of the table: outside it, under their battlefield as they
         see it (above it for a seat across the table). Inside the seat, so pointers and drawn
         cards find it by the seat. -->
    <div v-if="!handInDock" class="seat__hand" :class="{ 'seat__hand--across': top }" :data-hand="player.key" data-zone="hand" :title="`${player.handCount} card(s) in hand`">
      <span class="seat__hand-backs" :class="{ 'seat__hand-backs--sleeved': sleeve }" aria-hidden="true">
        <i v-for="(style, n) in handBacks" :key="n" :style="style"><GamesPlaySleeve :sleeve="sleeve" /></i>
      </span>
      <span class="seat__hand-count"><strong>{{ player.handCount }}</strong> <span class="seat__stat-label">{{ player.handCount === 1 ? 'Card' : 'Cards' }}</span></span>
    </div>
    <!-- One column beside the battlefield: command zone, library, graveyard, exile. -->
    <div class="seat__dock">
    <div class="seat__zones">
      <section
        v-for="pile in piles" :key="pile.zone" class="zone" :data-zone="pile.zone"
        :class="[`zone--${pile.zone}`, {
          'zone--selected': pile.cards.some(card => selected?.has(card.id)),
          'zone--holding': holding === pile.zone,
        }]"
        @dragover.prevent @drop.prevent.stop="emit('drop', $event, pile.zone, player.key)"
      >
        <h3 v-if="pile.zone === 'command'">{{ SHORT[pile.zone] }}</h3>
        <h3 v-else>
          <button type="button" class="zone__open" :title="`Show ${displayName(player.name)}'s ${PLAY_ZONES[pile.zone].toLowerCase()} in order`" @click.stop="emit('view', pile.zone, player.key)">
            {{ SHORT[pile.zone] }}
          </button>
        </h3>
        <div class="zone__cards">
          <GamesPlayCard
            v-for="(card, index) in pile.shown" :key="card.id" :card="card" :movable="canHandle(card, you)" :turned="turned"
            :class="{ 'table-card--dragging': draggingId === card.id || lifted?.has(card.id) }"
            :style="{ '--z': pile.shown.length - index }"
            :tokens="canPlay && pile.zone === 'command' && canHandle(card, you) ? tokensOf?.(card) : undefined"
            @contextmenu.prevent.stop="emit('menu', card, $event)" @click.stop="clickPileCard(card, $event, pile.zone)"
            @mouseenter="emit('hover', card)" @mouseleave="emit('hover', null); cancelHold()"
            @pointerdown="startHold($event, pile.zone)" @pointerup="cancelHold" @pointercancel="cancelHold"
            @dragstart="cancelHold(); emit('drag', card, $event)" @token="emit('token', card, $event)"
          />
          <span v-if="!pile.cards.length" class="zone__empty" />
          <span v-if="pile.zone !== 'command'" class="zone__count">{{ pile.cards.length }}</span>
        </div>
      </section>
      <section
        class="zone zone--library" data-zone="library"
        @dragover.prevent @drop.prevent.stop="emit('drop', $event, 'library', player.key)"
        @contextmenu.prevent.stop="mine && canPlay && emit('libraryMenu', $event)"
      >
        <h3 v-if="!mine || !canPlay">Library</h3>
        <h3 v-else>
          <button type="button" class="zone__open" title="Show your library in order" @click.stop="emit('view', 'library', player.key)">
            Library
          </button>
        </h3>
        <div class="zone__cards">
          <component
            :is="player.libraryCount && mine && canPlay ? 'button' : 'span'"
            v-if="player.libraryCount"
            :type="mine && canPlay ? 'button' : undefined"
            class="zone__deck" :data-library="player.key"
            :class="{ 'zone__deck--thin': player.libraryCount < 10, 'zone__deck--shuffling': shuffling, 'zone__deck--sleeved': sleeve, 'zone__deck--turned': turned }"
            :draggable="mine && canPlay ? 'true' : undefined"
            :aria-label="mine && canPlay ? 'Your library: click to list it in order, or drag the top card anywhere' : undefined"
            :title="mine && canPlay ? 'Click to list your library · drag to move the top card · right-click for more' : undefined"
            @click.stop="mine && canPlay && emit('view', 'library', player.key)"
            @dragstart="mine && canPlay && emit('dragTop', $event)"
          >
            <GamesPlaySleeve :sleeve="sleeve" />
            <template v-if="shuffling">
              <span class="zone__riffle zone__riffle--left"><GamesPlaySleeve :sleeve="sleeve" /></span>
              <span class="zone__riffle zone__riffle--right"><GamesPlaySleeve :sleeve="sleeve" /></span>
            </template>
          </component>
          <span v-else class="zone__empty" :data-library="player.key" />
          <span class="zone__count">{{ player.libraryCount }}</span>
        </div>
      </section>
    </div>
    </div>
  </section>
</template>

<style lang="scss" scoped>
.seat {
  position: relative;
  display: grid;
  grid-template-areas: 'field zones';
  // Fixed sizes from the table (pages/play/table/[id].vue): the same on every screen.
  grid-template-rows: var(--field-h, 400px);
  grid-template-columns: var(--field-w, 720px) var(--dock-w, 162px);
  flex: none;
  // No gap between battlefield and zones: one cloth runs under both. A thin frame between seats.
  gap: 0;
  min-width: 0;
  min-height: 0;
  padding: 1px;
  // Matte green felt: a soft centre light, fine grain and a dark rim. The other cloths
  // below swap these; custom properties take Sass values only through #{}.
  --felt:
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.1  0 0 0 0 0.16  0 0 0 0 0.12  0 0 0 0.35 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"),
    radial-gradient(ellipse at 50% 50%, #34503f, #263b2f 62%, #1c2c23);
  --felt-shadow: inset 0 0 36px rgba(0, 0, 0, 0.55), inset 0 0 0 1px #{rgba($color-accent, 0.08)};
  // The felt outside the play area is dimmed by this much, the zone column too: just enough to
  // tell them from the play area.
  --felt-dim: rgba(0, 0, 0, 0.07);
  // The player's colour, for the frame while they are on turn (the table page sets it).
  --seat-color: #{$color-primary-light};
  background: linear-gradient(180deg, rgba(16, 14, 12, 0.92), rgba(8, 7, 6, 0.94));
  border: 1px solid rgba($color-accent, 0.16);
  box-shadow: inset 0 0 0 1px rgba(8, 7, 6, 0.9), inset 0 0 0 2px rgba($color-accent, 0.06);
  transition: border-color $transition-base, box-shadow $transition-base, opacity $transition-base;

  &--zones-left {
    grid-template-areas: 'zones field';
    grid-template-columns: var(--dock-w, 162px) var(--field-w, 720px);
  }

  // On turn: a frame in the player's colour (--seat-color; blood red without one). Every 5s a
  // tongue of fire runs round it once and the glow flares; in between the frame rests.
  &--current {
    border-color: color-mix(in srgb, var(--seat-color) 60%, transparent);
    animation: seat-smoulder 5s ease-in-out infinite;

    &::before {
      content: '';
      position: absolute;
      inset: -1px;
      z-index: 4;
      padding: 2px;
      background: conic-gradient(
        from var(--seat-flame-angle),
        transparent 0deg,
        transparent 160deg,
        color-mix(in srgb, var(--seat-color) 35%, transparent) 230deg,
        color-mix(in srgb, var(--seat-color) 80%, transparent) 290deg,
        var(--seat-color) 330deg,
        color-mix(in srgb, var(--seat-color) 55%, #fff) 352deg,
        transparent 360deg
      );
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
      opacity: 0;
      animation: seat-flame 5s linear infinite;
      pointer-events: none;
    }
  }

  &--out {
    opacity: 0.5;
    filter: grayscale(0.7);
  }

  // Their table is closed: a faint red wash over the whole seat, cards, zones and the
  // "Disconnected" band too (the battlefield is isolated, so the band cannot rise above it).
  // The life tile stays above it. Conceding greys a seat out the same way.
  &--offline {
    border-color: rgba($color-primary-light, 0.45);

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 540;
      background: rgba($color-primary, 0.16);
      box-shadow: inset 0 0 60px rgba($color-primary-dark, 0.45);
      pointer-events: none;
    }
  }
}

@property --seat-flame-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

// One lap in the first 2s of the cycle, fading in and out; hidden for the other 3s.
@keyframes seat-flame {
  0% { --seat-flame-angle: 0deg; opacity: 0; }
  5% { opacity: 1; }
  35% { opacity: 1; }
  40%, 100% { --seat-flame-angle: 360deg; opacity: 0; }
}

// The glow, in the player's colour, flares unevenly, like a forge, while the flame runs, then
// rests; the dark inner rings stay put.
@keyframes seat-smoulder {
  0%, 45%, 100% {
    box-shadow: inset 0 0 0 1px rgba(8, 7, 6, 0.9), inset 0 0 0 2px color-mix(in srgb, var(--seat-color) 20%, transparent), 0 0 10px color-mix(in srgb, var(--seat-color) 35%, transparent);
  }
  14% {
    box-shadow: inset 0 0 0 1px rgba(8, 7, 6, 0.9), inset 0 0 0 2px color-mix(in srgb, var(--seat-color) 40%, transparent), 0 0 24px color-mix(in srgb, var(--seat-color) 50%, transparent);
  }
  22% {
    box-shadow: inset 0 0 0 1px rgba(8, 7, 6, 0.9), inset 0 0 0 2px color-mix(in srgb, var(--seat-color) 25%, transparent), 0 0 14px color-mix(in srgb, var(--seat-color) 40%, transparent);
  }
  32% {
    box-shadow: inset 0 0 0 1px rgba(8, 7, 6, 0.9), inset 0 0 0 2px color-mix(in srgb, var(--seat-color) 35%, transparent), 0 0 28px color-mix(in srgb, var(--seat-color) 55%, transparent);
  }
}

@media (prefers-reduced-motion: reduce) {
  .seat--current,
  .seat--current::before {
    animation: none;
  }

  .seat--current {
    box-shadow: inset 0 0 0 1px rgba(8, 7, 6, 0.9), inset 0 0 0 2px color-mix(in srgb, var(--seat-color) 30%, transparent), 0 0 18px color-mix(in srgb, var(--seat-color) 45%, transparent);
  }
}

// ── Name, life and hand ─────────────────────────────────────────────────────

// At the seat's outer corner (the piles' side). The table's edge lies --rim past the seat's
// (the table page sets it: its padding and rim). The portrait is centred on that corner; the
// life row comes out from under it along the table's edge, centred on the same line, and the
// name sits beyond the row, outside the table. Below the table for the near row, above it for
// seats across; on the left for a seat with its piles there.
.seat__plate {
  --portrait: 136px;
  position: absolute;
  inset: 0;
  // Over the seat's "Disconnected" wash (540), its band (550) and the life flash (555): the
  // portrait and life row are never tinted by them.
  z-index: 560;
  pointer-events: none;

  > * { pointer-events: auto; }
}

// One column on the portrait's axis, from just past the portrait towards the middle of the table;
// a long one wraps into a second column further out. A land with a choice of types lies across,
// reaching away from the table; its name shows on hover.
.seat__mana {
  --pip: 38px;
  position: absolute;
  left: calc(100% + var(--rim, 29px) - var(--pip) / 2);
  bottom: calc(var(--portrait) / 2 - var(--rim, 29px) + 10px);
  max-height: calc(100% - var(--portrait) / 2 + var(--rim, 29px) - 16px);
  display: flex;
  flex-direction: column-reverse;
  flex-wrap: wrap;
  align-items: flex-start;
  align-content: flex-start;
  gap: 4px 10px;
  pointer-events: none;

  .seat__plate--left & {
    left: auto;
    right: calc(100% + var(--rim, 29px) - var(--pip) / 2);
    // Wrapped in reverse, the cross axis runs right to left: flex-start is the portrait's side.
    flex-wrap: wrap-reverse;
  }

  .seat__plate--across & {
    bottom: auto;
    top: calc(var(--portrait) / 2 - var(--rim, 29px) + 10px);
    flex-direction: column;
  }
}

.seat__mana-entry {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  pointer-events: auto;
  transition: filter $transition-fast, opacity $transition-fast, transform $transition-fast;

  .seat__plate--left & { flex-direction: row-reverse; }

  img {
    display: block;
    width: var(--pip);
    height: var(--pip);
    border-radius: 50%;
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(0, 0, 0, 0.55);
  }

  &:is(button) {
    cursor: pointer;

    &:hover { transform: scale(1.08); }
    &:focus-visible { outline: 2px solid $color-accent; outline-offset: 2px; border-radius: 999px; }
  }

  // Added by hand: a thin gold ring tells it from a land's mana.
  &--extra img {
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.8), 0 0 0 2px rgba($color-accent, 0.85);
  }

  // Spent: grey and sunk, clearly apart even from black mana, which is grey already.
  &--used {
    filter: grayscale(1) brightness(0.45);
    opacity: 0.5;

    img { box-shadow: none; }
  }
}

.seat__crest {
  position: absolute;
  z-index: 1;
  top: calc(100% + var(--rim, 17px) - var(--portrait) / 2);
  right: calc(0px - var(--rim, 17px) - var(--portrait) / 2);
  width: var(--portrait);
  height: var(--portrait);
  filter: drop-shadow(0 6px 10px rgba(0, 0, 0, 0.85));
  cursor: context-menu;

  .seat__plate--left & {
    right: auto;
    left: calc(0px - var(--rim, 17px) - var(--portrait) / 2);
  }

  .seat__plate--across & {
    top: auto;
    bottom: calc(100% + var(--rim, 17px) - var(--portrait) / 2);
  }
}

// The rim runs red as life runs low (--danger, 0–1), with the life row beside it: a red metal
// rim over the portrait's own, as strong as the danger. Only the rim shows it: the channel and
// picture lie above.
.seat__crest :deep(.player-portrait__frame)::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, #ff9aa9 0%, #{$color-danger} 30%, #{$color-primary-dark} 55%, #{$color-danger} 80%, #ff9aa9 100%);
  opacity: var(--danger, 0);
  transition: opacity $transition-base;
}

// Washed with the board's colour while its life flash shows.
.seat__crest-flash {
  position: absolute;
  inset: 0;
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  background: rgb(var(--flash));
  opacity: 0;
  pointer-events: none;
  animation: crest-flash 1.1s ease-out;

  &--gain { --flash: 30 170 70; }
  &--loss { --flash: 200 20 20; }
}

@keyframes crest-flash {
  0%, 30% { opacity: 0.55; }
  100% { opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .seat__crest-flash { animation: none; opacity: 0.35; }
}

// The life row, its middle on the table's edge and its inner end under the portrait (padded
// clear of it), so it reads as coming out of the portrait.
.seat__who {
  position: absolute;
  top: calc(100% + var(--rim, 17px));
  right: calc(0px - var(--rim, 17px));
  transform: translateY(-50%);

  .seat__plate--left & {
    right: auto;
    left: calc(0px - var(--rim, 17px));
  }

  .seat__plate--across & {
    top: auto;
    bottom: calc(100% + var(--rim, 17px));
    transform: translateY(50%);
  }

  // Its outer end runs out to a point on the table's edge line (the row's middle), so the row
  // grows out of the table's border; wood and gold like the table's rim. --shape is the outline,
  // pointing away from the portrait.
  --wedge: 24px;
  --shape: polygon(var(--wedge) 0, 100% 0, 100% 100%, var(--wedge) 100%, 0 50%);
  filter: drop-shadow(0 6px 8px rgba(0, 0, 0, 0.8));

  .seat__plate--left & {
    --shape: polygon(0 0, calc(100% - var(--wedge)) 0, 100% 50%, calc(100% - var(--wedge)) 100%, 0 100%);
  }

  // The gold edge: the same outline a pixel larger, behind the row.
  &::before {
    content: '';
    position: absolute;
    inset: -1px;
    background: linear-gradient(180deg, rgba($color-accent, 0.55), rgba($color-accent, 0.25));
    clip-path: var(--shape);
  }

  // Doubled class: as specific as the tile's own look, which it replaces here.
  :deep(.life-tile.life-tile--row) {
    z-index: 1;
    padding-right: calc(var(--portrait) / 2 + 10px);
    padding-left: calc(var(--wedge) + 6px);
    border-color: transparent;
    clip-path: var(--shape);
    // The rim's wood, running red with --danger as the tile does.
    background:
      radial-gradient(120% 140% at 50% 0%, color-mix(in srgb, rgba(#4a3524, 0.55) var(--cool), rgba(150, 24, 14, 0.6)), transparent 70%),
      linear-gradient(180deg, color-mix(in srgb, #1f1711 var(--cool), #5a0a06), color-mix(in srgb, #100c09 var(--cool), #2e0504));
    box-shadow: none;
  }

  // A locked life total, for everyone: pewter and slate instead of gilt and wood, still running
  // red with --danger.
  &.seat__who--sealed::before {
    background: linear-gradient(180deg, rgba(#a3a3a3, 0.55), rgba(#a3a3a3, 0.25));
  }

  &.seat__who--sealed :deep(.life-tile.life-tile--row) {
    background:
      radial-gradient(120% 140% at 50% 0%, color-mix(in srgb, rgba(#3c3c3c, 0.55) var(--cool), rgba(150, 24, 14, 0.6)), transparent 70%),
      linear-gradient(180deg, color-mix(in srgb, #1a1a1a var(--cool), #5a0a06), color-mix(in srgb, #0d0d0d var(--cool), #2e0504));
  }

  .seat__plate--left & :deep(.life-tile.life-tile--row) {
    padding-right: calc(var(--wedge) + 6px);
    padding-left: calc(var(--portrait) / 2 + 10px);
  }

  // On the right the row runs the other way: commanders first, then − life +, nearest the portrait.
  .seat__plate:not(.seat__plate--left) & :deep(.life-tile--row) {
    flex-direction: row-reverse;

    .life-tile__cmd {
      padding: 0 8px 0 0;
      border-left: 0;
      border-right: 1px solid rgba($color-accent, 0.18);
    }
  }
}

// The add-mana buttons: small symbols on the table's side of the life row (the name is on the
// other side), beside the portrait and reading W U B R G C from left to right on either side.
.seat__add-mana {
  position: absolute;
  z-index: 2;
  bottom: calc(100% + 5px);
  right: calc(var(--portrait) / 2 + 10px);
  display: flex;
  gap: 5px;

  .seat__plate--left & {
    right: auto;
    left: calc(var(--portrait) / 2 + 10px);
  }

  .seat__plate--across & {
    bottom: auto;
    top: calc(100% + 5px);
  }
}

.seat__add-mana-button {
  flex: none;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  cursor: pointer;
  opacity: 0.7;
  transition: opacity $transition-fast, transform $transition-fast;

  img {
    display: block;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.85), 0 0 0 1px rgba(0, 0, 0, 0.55);
  }

  &:hover,
  &:focus-visible { opacity: 1; transform: scale(1.15); }
  &:active { transform: scale(0.95); }
  &:focus-visible { outline: 2px solid $color-accent; outline-offset: 2px; }
}

// Name and any tag: the target of the right-click menu.
.seat__player {
  position: absolute;
  top: calc(100% + 4px);
  right: calc(var(--portrait) / 2 + 10px);
  display: flex;
  align-items: center;
  gap: 10px;

  .seat__plate:not(.seat__plate--left) & { flex-direction: row-reverse; }

  .seat__plate--left & {
    right: auto;
    left: calc(var(--portrait) / 2 + 10px);
  }

  .seat__plate--across & {
    top: auto;
    bottom: calc(100% + 4px);
  }

  h2 {
    flex: none;
    margin: 0;
    color: $color-accent-light;
    font-family: $font-family-ui;
    font-size: 1.45rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.04em;
    line-height: 1.1;
    white-space: nowrap;
    text-shadow: 0 0 4px rgba(0, 0, 0, 0.95), 0 2px 3px rgba(0, 0, 0, 0.9);
  }

  .seat__plate--current & h2 { color: $color-accent; }
}

.seat__portrait { flex: none; }

.seat__tag {
  align-self: center;
  padding: 2px 8px;
  border: 1px solid rgba($color-text-muted, 0.4);
  background: rgba(0, 0, 0, 0.35);
  color: $color-text-muted;
  @include ui-label(0.7rem);

  &--turn {
    border-color: rgba($color-accent, 0.6);
    background: rgba($color-accent, 0.16);
    color: $color-accent-light;
  }

  &--you {
    border-color: rgba($color-primary-light, 0.6);
    background: rgba($color-primary, 0.35);
    color: $color-text;
  }
}

.seat__stat-label {
  @include ui-label(0.55rem);
  color: $color-text-muted;
}

// Outside the table, centred on the battlefield: the grid area is its containing block. It lies
// past the table's rim (--hand-gap from the seat's edge, set by the table page), the backs
// nearest the table, the count beyond them.
.seat__hand {
  grid-area: field;
  position: absolute;
  top: calc(100% + var(--hand-gap, 24px));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  text-shadow: 0 0 3px rgba(0, 0, 0, 0.95), 0 1px 2px rgba(0, 0, 0, 0.9);

  // A seat across the table holds its hand above the table, the fan turned towards its owner.
  &--across {
    top: auto;
    bottom: calc(100% + var(--hand-gap, 24px));
    flex-direction: column-reverse;

    .seat__hand-backs { transform: rotate(180deg); }
  }

  strong {
    font-family: $font-family-ui;
    font-size: 1.1rem;
    color: $color-text;
    font-variant-numeric: tabular-nums;
  }
}

.seat__hand-count {
  display: flex;
  align-items: baseline;
  gap: 4px;
  line-height: 1;
}

.seat__hand-backs {
  display: flex;
  align-items: flex-end;
  // Room for the outer backs to tilt without reaching past the column's edge.
  padding: 0 4px;

  i {
    display: block;
    flex: none;
    width: 38px;
    height: 53px;
    border-radius: 2px;
    overflow: hidden;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.8), 1px 1px 3px rgba(0, 0, 0, 0.45);
    transform-origin: 50% 120%;
    transform: translateY(var(--drop, 0)) rotate(var(--angle, 0deg));

    & + i { margin-left: -22px; }
  }

  &--sleeved i { border-radius: 0; }
}

// ── Battlefield ─────────────────────────────────────────────────────────────

.seat__field {
  grid-area: field;
  container-type: size;
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

// Alone in a shorter row (three players): one cloth over the whole row, out to the table's rim,
// and the seat itself only a faint dashed line. A mat stays on the seat.
.seat--lone {
  background: none;
  border-color: transparent;
  box-shadow: none;

  .seat__felt {
    margin-inline: calc(-1px - var(--spread));
    border-color: transparent;
  }

  .seat__mat { inset: 0 calc(1px + var(--spread)); }
}

.seat__outline {
  position: absolute;
  inset: 0;
  z-index: 3;
  border: 2px dashed rgba($color-accent, 0.2);
  pointer-events: none;
}

// The cloth under the battlefield and the zone column, across the whole row.
.seat__felt {
  grid-row: field;
  grid-column: 1 / -1;
  position: relative;
  overflow: hidden;
  background: var(--felt);
  border: 1px solid rgba(0, 0, 0, 0.55);
  box-shadow: var(--felt-shadow);
  pointer-events: none;
}

.seat__area {
  position: absolute;
  inset: 0;
  container-type: size;
  // One card size on every battlefield, in table pixels: the camera scales it with the table.
  --card-w: 78px;
}

// Blue felt: the green cloth's light and grain, dyed a deep navy.
.seat--blue {
  --felt:
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.08  0 0 0 0 0.12  0 0 0 0 0.2  0 0 0 0.35 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"),
    radial-gradient(ellipse at 50% 50%, #33506f, #253c56 62%, #1b2b40);

  .seat__mark { color: rgba(#e4ecf6, 0.06); }
}

// Slate: a dark grey cloth fading to black at the rim, with no tint at all.
.seat--slate {
  --felt:
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.14  0 0 0 0 0.14  0 0 0 0 0.15  0 0 0 0.35 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"),
    radial-gradient(ellipse at 50% 50%, #34363a, #222326 62%, #111213);
  --felt-shadow: inset 0 0 40px rgba(0, 0, 0, 0.7), inset 0 0 0 1px #{rgba($color-accent, 0.08)};

  .seat__mark { color: rgba(#ffffff, 0.05); }
}

// Embers and ash: a charcoal cloth with a dim red glow, for players who prefer it to the felt.
.seat--ember {
  --felt:
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.16  0 0 0 0 0.06  0 0 0 0 0.05  0 0 0 0.4 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"),
    radial-gradient(ellipse at 50% 55%, #{rgba($color-primary, 0.32)}, transparent 70%),
    radial-gradient(ellipse at 50% 50%, #1d1110, #120b0a 62%, #0a0706);
  --felt-shadow: inset 0 0 40px rgba(0, 0, 0, 0.7), inset 0 0 0 1px #{rgba($color-primary-light, 0.12)};

  .seat__mark { color: rgba($color-accent, 0.05); }
}

// The player's own mat fills the battlefield, dimmed at the rim so cards stay readable.
.seat__mat {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    user-select: none;
  }

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 50% 50%, rgba(0, 0, 0, 0.08), rgba(0, 0, 0, 0.5));
    box-shadow: inset 0 0 36px rgba(0, 0, 0, 0.6);
  }
}

.seat__field--mat .seat__mark { display: none; }

.seat__away {
  position: absolute;
  inset: 50% 0 auto;
  z-index: 550;
  display: grid;
  justify-items: center;
  gap: 4px;
  margin: 0;
  padding: 10px 12px;
  transform: translateY(-50%);
  background: linear-gradient(90deg, transparent, rgba(6, 5, 4, 0.72) 18%, rgba(6, 5, 4, 0.72) 82%, transparent);
  text-align: center;
  text-shadow: 0 0 4px #000, 0 2px 6px rgba(0, 0, 0, 0.9);
  pointer-events: none;
  user-select: none;

  strong {
    color: $color-primary-light;
    @include ui-label(clamp(1rem, 12cqh, 3rem));
    letter-spacing: 0.18em;
    line-height: 1;
  }

  small {
    color: $color-text-muted;
    font-size: clamp(0.62rem, 3.4cqh, 0.85rem);
  }
}

// Over the battlefield, its cards and a "Disconnected" band, never catching the pointer.
.seat__flash {
  --flash: 200, 20, 20;
  --flash-text: #ff5a4a;
  position: absolute;
  inset: 0;
  z-index: 555;
  display: grid;
  place-items: center;
  pointer-events: none;
  animation: seat-flash 1.1s ease-out forwards;

  &--gain {
    --flash: 30, 170, 70;
    --flash-text: #6ee58f;
  }

  strong {
    font-family: $font-family-ui;
    font-size: 12rem;
    font-weight: $font-weight-bold;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--flash-text);
    text-shadow: 0 0 40px rgba(var(--flash), 0.8), 0 6px 14px rgba(0, 0, 0, 0.9);
  }
}

@keyframes seat-flash {
  0% {
    opacity: 0;
    background: rgba(var(--flash), 0.34);
    box-shadow: inset 0 0 0 4px rgba(var(--flash), 0.95), inset 0 0 90px rgba(var(--flash), 0.6);
  }
  10% { opacity: 1; }
  70% { opacity: 1; }
  100% {
    opacity: 0;
    background: rgba(var(--flash), 0.12);
    box-shadow: inset 0 0 0 2px rgba(var(--flash), 0.4), inset 0 0 40px rgba(var(--flash), 0.2);
  }
}

@media (prefers-reduced-motion: reduce) {
  .seat__flash { animation: none; background: rgba(var(--flash), 0.24); }
}

.seat__mark {
  position: absolute;
  inset: 50% 0 auto;
  transform: translateY(-50%);
  overflow: hidden;
  color: rgba(#e8f0e4, 0.06);
  font-family: $font-family-ornament;
  font-size: clamp(1.5rem, 22cqh, 7rem);
  line-height: 1;
  text-align: center;
  white-space: nowrap;
  pointer-events: none;
  user-select: none;
}

// Measured on drop, so a dropped card lands where the pointer let go of it.
.seat__probe {
  position: absolute;
  width: var(--card-w);
  height: calc(var(--card-w) * 1.397);
  visibility: hidden;
  pointer-events: none;
}

.seat__card {
  position: absolute;
  // The pile order from fieldDepth, set as a variable so hovering can still lift a card over it.
  z-index: var(--card-z, auto);
  // Moved from a menu, by another player's selection or by the table: the card glides to its new place.
  transition: left 0.35s cubic-bezier(0.2, 0.7, 0.3, 1), top 0.35s cubic-bezier(0.2, 0.7, 0.3, 1), bottom 0.35s cubic-bezier(0.2, 0.7, 0.3, 1);

  &--still { transition: none; }

  @media (prefers-reduced-motion: reduce) { transition: none; }

  // Above lands in a row, which lie on top of each other from left to right.
  &:is(:hover, :focus-within) { z-index: 500; }

  // A selected card wears a bright gilt ring until the selection is cleared.
  // Attacking: an ember ring; attacking you, a stronger red glow that breathes. A selection's
  // gilt ring, after it, still shows over either.
  &--attacking > .table-card {
    box-shadow:
      0 0 0 2px rgba(#ff9440, 0.85),
      0 0 14px 1px rgba(#ff9440, 0.45),
      0 6px 14px -4px rgba(0, 0, 0, 0.9);
  }

  &--attacking-you > .table-card {
    box-shadow:
      0 0 0 3px #ff5a4d,
      0 0 26px 6px rgba(#ff3b2f, 0.75),
      0 6px 14px -4px rgba(0, 0, 0, 0.9);
    animation: seat-card-attacking-you 1.4s ease-in-out infinite;
  }

  &--selected > .table-card {
    box-shadow:
      0 0 0 2px $color-accent-light,
      0 0 16px 2px rgba($color-accent, 0.6),
      0 6px 14px -4px rgba(0, 0, 0, 0.9);
  }

  // Held down: a gilt ring grows around the card until its stack is selected.
  &--holding > .table-card {
    box-shadow: 0 0 0 1px rgba($color-accent, 0.6), 0 0 14px rgba($color-accent, 0.4);
    transition: box-shadow 0.45s ease-in;
  }

  // Picked up: a faint ghost stays behind until the card is dropped or the drag is cancelled.
  &--dragging { opacity: 0.35; }
}

.table-card--dragging { opacity: 0.35; }

@keyframes seat-card-attacking-you {
  50% {
    box-shadow:
      0 0 0 3px #ff7a6e,
      0 0 38px 12px rgba(#ff3b2f, 0.9),
      0 6px 14px -4px rgba(0, 0, 0, 0.9);
  }
}

@media (prefers-reduced-motion: reduce) {
  .seat__card--attacking-you > .table-card { animation: none; }
}

// ── Highlight zone ──────────────────────────────────────────────────────────

// Over the whole battlefield and every card on it (up to 500), under the "Disconnected" band and
// the life flash. Only the cards catch the pointer: the battlefield around them stays in reach.
.seat__show {
  --show-gap: 16px;
  // Over twice a battlefield card. The more are held up, the smaller, so they share one row; at
  // a battlefield card's size they start a second row instead.
  --card-w: clamp(78px, calc((92cqw - (var(--show-count, 1) - 1) * var(--show-gap)) / var(--show-count, 1)), 176px);
  position: absolute;
  inset: 0;
  z-index: 520;
  display: flex;
  flex-wrap: wrap;
  align-content: center;
  justify-content: center;
  gap: var(--show-gap);
  padding: 10px 4cqw;
  pointer-events: none;

  // A pool of shade under them, so they stand out from a full battlefield.
  &::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 62% 58% at 50% 50%, rgba(0, 0, 0, 0.5), transparent 72%);
    pointer-events: none;
  }

  > .table-card {
    pointer-events: auto;
    // Lifted off the table: a gilt rim, a glow and a long shadow. It rises into place, then bobs gently.
    box-shadow:
      0 0 0 1px rgba($color-accent-light, 0.75),
      0 0 30px 2px rgba($color-accent, 0.35),
      0 30px 36px -12px rgba(0, 0, 0, 0.95);
    animation: seat-show-in 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.2), seat-show-float 3.6s ease-in-out 0.3s infinite;

    &:hover {
      box-shadow:
        0 0 0 2px $color-accent-light,
        0 0 36px 4px rgba($color-accent, 0.55),
        0 30px 36px -12px rgba(0, 0, 0, 0.95);
    }
  }
}

// `translate` and `scale`, so the card's own transform is left alone.
@keyframes seat-show-in {
  from { opacity: 0; scale: 0.5; }
}

@keyframes seat-show-float {
  0%, 100% { translate: 0 0; }
  50% { translate: 0 -5px; }
}

@media (prefers-reduced-motion: reduce) {
  .seat__show > .table-card { animation: none; }
}

// ── Labelled areas ──────────────────────────────────────────────────────────

.node-area {
  position: absolute;
  border: 1px dashed rgba($color-accent-light, 0.55);
  background: rgba($color-accent, 0.07);
  box-shadow: inset 0 0 24px rgba($color-accent, 0.08);
  pointer-events: none;

  &--moving { border-style: solid; background: rgba($color-accent, 0.14); }
  &--editing { border-style: solid; border-color: $color-accent-light; }

  &:hover .node-area__tools { opacity: 1; }
}

.node-area__label {
  position: absolute;
  top: 3px;
  left: 4px;
  max-width: calc(100% - 8px);
  max-height: calc(100% - 6px);
  overflow: hidden;
  padding: 1px 4px;
  color: $color-accent-light;
  // No plate behind the text: a dark halo keeps it readable on felt, mats and cards.
  text-shadow: 0 0 3px rgba(0, 0, 0, 0.95), 0 1px 2px rgba(0, 0, 0, 0.9);
  font-family: $font-family-ui;
  font-size: clamp(9px, 4.2cqh, 15px);
  font-weight: $font-weight-semibold;
  line-height: 1.25;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  pointer-events: auto;
  user-select: none;

  &--mine { cursor: move; }
}

// Resize grips while the area is edited: a strip along each edge, a square on each corner. n is
// the edge at the area's y (its top, or its bottom on a mirrored seat), s the one across.
.node-area__handle {
  --grip: 10px;
  position: absolute;
  // Over the cards (their own z-index counts up from 1, 500 when hovered): a grip under a card
  // could not be reached.
  z-index: 510;
  pointer-events: auto;
  touch-action: none;

  &--n, &--s { left: calc(var(--grip) / 2); right: calc(var(--grip) / 2); height: var(--grip); cursor: ns-resize; }
  &--w, &--e { top: calc(var(--grip) / 2); bottom: calc(var(--grip) / 2); width: var(--grip); cursor: ew-resize; }
  &--n, &--nw, &--ne { top: calc(var(--grip) / -2); }
  &--s, &--sw, &--se { bottom: calc(var(--grip) / -2); }
  &--w, &--nw, &--sw { left: calc(var(--grip) / -2); }
  &--e, &--ne, &--se { right: calc(var(--grip) / -2); }
  &--nw, &--ne, &--sw, &--se {
    width: var(--grip);
    height: var(--grip);
    border: 1px solid $color-accent-light;
    background: rgba(8, 7, 6, 0.85);
  }
  &--nw, &--se { cursor: nwse-resize; }
  &--ne, &--sw { cursor: nesw-resize; }
}
// On a mirrored seat y runs upwards: the n grip sits on the bottom edge.
.seat__area--mirrored .node-area__handle {
  &--n, &--nw, &--ne { top: auto; bottom: calc(var(--grip) / -2); }
  &--s, &--sw, &--se { bottom: auto; top: calc(var(--grip) / -2); }
  &--nw, &--se { cursor: nesw-resize; }
  &--ne, &--sw { cursor: nwse-resize; }
}

.node-area__tools {
  position: absolute;
  top: 2px;
  right: 2px;
  display: flex;
  gap: 2px;
  opacity: 0;
  pointer-events: auto;
  transition: opacity $transition-fast;

  button {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 1px solid rgba($color-accent, 0.4);
    background: rgba(8, 7, 6, 0.85);
    color: $color-accent-light;
    font-size: 0.75rem;
    line-height: 1;
    cursor: var(--cursor-pointer, pointer);

    &:hover { border-color: $color-accent; }
  }
}

// ── Pencil lines ────────────────────────────────────────────────────────────

// No z-index: drawn after the areas, and under every card (each has a z-index of its own).
.seat__lines {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;

  path {
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
}

// ── Graveyard, exile, command zone, library ─────────────────────────────────

.seat__dock {
  grid-area: zones;
  position: relative;
  // Above the battlefield, so the expanded zones can lie over its edge.
  z-index: 4;
  // On the cloth, dimmed a little: part of the table, not of the battlefield. Its size is fixed
  // like the battlefield's; a longer name reaches over the battlefield.
  --card-w: 84px;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
  padding-block: 6px;
  min-width: 0;
  min-height: 0;
  background: var(--felt-dim);
}


.seat__field { isolation: isolate; }

// Over the whole battlefield, above its cards, without catching the pointer: the click that
// dismisses it still lands on whatever is underneath.
.seat__upkeep {
  position: absolute;
  inset: 0;
  z-index: 50;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 12px;
  pointer-events: none;
  text-align: center;
  animation: seat-upkeep-flash 1s ease-in-out infinite;

  strong {
    font-family: $font-family-ornament;
    font-size: clamp(22px, 9cqh, 64px);
    line-height: 1;
    color: #ff4d4d;
    text-shadow: 0 0 18px rgba(255, 40, 40, 0.75), 0 2px 4px rgba(0, 0, 0, 0.9);
  }

  span {
    max-width: 80%;
    font-family: $font-family-ui;
    font-size: clamp(11px, 3cqh, 16px);
    color: #ffd6d6;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
  }
}

@keyframes seat-upkeep-flash {
  0%, 100% {
    background: rgba(200, 20, 20, 0.12);
    box-shadow: inset 0 0 0 2px rgba(255, 60, 60, 0.45), inset 0 0 30px rgba(255, 30, 30, 0.25);
  }
  50% {
    background: rgba(200, 20, 20, 0.34);
    box-shadow: inset 0 0 0 3px rgba(255, 70, 70, 0.95), inset 0 0 60px rgba(255, 30, 30, 0.6);
  }
}

.seat-upkeep-leave-active { transition: opacity 0.2s ease; }
.seat-upkeep-leave-to { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .seat__upkeep {
    animation: none;
    background: rgba(200, 20, 20, 0.28);
    box-shadow: inset 0 0 0 3px rgba(255, 70, 70, 0.9);
  }
}

// The piles under each other, command zone over library, each showing only its top card. The
// command zone lies nearest the middle of the table, so a seat across the table has them the
// other way round, from its bottom edge; the far end stays clear for the portrait.
.seat__zones {
  grid-row: 1;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 2px;

  .seat--top & { flex-direction: column-reverse; }
}

.zone {
  flex: none;
  min-width: 0;
  // No frame: the empty piles' dashed outlines and the labels mark the zones well enough.
  padding: 3px 8px;

  h3 {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    margin: 0 0 1px;
    color: $color-text-muted;
    @include ui-label(0.62rem);
    letter-spacing: 0.04em;
    line-height: 1.15;
    text-align: left;
    // No plate behind the text: a dark halo keeps it readable on felt and mats.
    text-shadow: 0 0 3px rgba(0, 0, 0, 0.95), 0 1px 2px rgba(0, 0, 0, 0.9);
  }

  // Held down: a gilt ring grows around the pile until it is selected.
  &--holding {
    border-color: rgba($color-accent, 0.6);
    box-shadow: 0 0 0 1px rgba($color-accent, 0.5), 0 0 14px rgba($color-accent, 0.35);
    transition: border-color 0.45s ease-in, box-shadow 0.45s ease-in;
  }

  // The whole pile is selected: it wears the bright ring of selected battlefield cards.
  &--selected {
    border-color: $color-accent-light;
    box-shadow: 0 0 0 1px $color-accent-light, 0 0 16px 2px rgba($color-accent, 0.6);
  }

  // The card you carry will land here (set by the page while you drag, on your screen only):
  // a soft gilt glow behind the pile.
  &[data-snap] {
    border-radius: $border-radius-md;
    background: rgba($color-accent, 0.16);
    box-shadow: 0 0 0 1px rgba($color-accent-light, 0.7), 0 0 18px 3px rgba($color-accent, 0.45);
    transition: background 0.15s ease, box-shadow 0.15s ease;

    h3 { color: $color-accent-light; }
  }

  &--command { order: -2; }
  &--library { order: -1; }
}

.zone__open {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  cursor: var(--cursor-pointer, pointer);

  &:hover { color: $color-accent-light; }
}

.zone__cards {
  position: relative;
  display: flex;
  justify-content: flex-start;
  min-height: calc(var(--card-w) * 1.397);
  // Scrolling sideways clips top and bottom too: room inside the box for a card's hover ring,
  // given back outside so the column keeps its spacing.
  padding-block: 4px;
  margin-block: -4px;
  overflow-x: auto;
  scrollbar-width: thin;

  // A pile fans its cards; the newest sits on the left, fully visible.
  > .table-card {
    z-index: var(--z);

    & + .table-card { margin-left: calc(var(--card-w) * -0.66); }

    &:is(:hover, :focus-visible) { z-index: 99; }
  }
}

// The pile's size, written on the pile itself. The pointer goes through it to the card.
.zone__count {
  position: absolute;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: clamp(0.8rem, calc(var(--card-w) * 0.3), 1.35rem);
  font-weight: $font-weight-semibold;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 0 3px rgba(0, 0, 0, 0.95), 0 1px 3px rgba(0, 0, 0, 0.9);
  pointer-events: none;
}

// The library holds a single deck, which needs room to riffle.
.zone--library .zone__cards { overflow: visible; }

.zone__empty {
  display: block;
  width: var(--card-w);
  height: calc(var(--card-w) * 1.397);
  border: 1px dashed rgba($color-accent, 0.28);
  border-radius: calc(var(--card-w) * 0.05);
}

.zone__deck {
  position: relative;
  display: block;
  padding: 0;
  border: 0;
  background: none;
  cursor: var(--cursor-default, default);

  &:is(button) { cursor: grab; }
  &:is(button):hover { outline: 1px solid $color-accent; }

  // The deck's top sleeve faces its owner across the table, like the cards.
  &--turned > :is(.sleeve, .sleeve-plain) { transform: rotate(180deg); }

  width: var(--card-w);
  height: calc(var(--card-w) * 1.397);
  border-radius: calc(var(--card-w) * 0.05);
  box-shadow: 1px 1px 0 #1a1612, 2px 2px 0 #0b0a08, 3px 3px 0 #1a1612, 4px 4px 0 #0b0a08, 4px 6px 10px rgba(0, 0, 0, 0.8);

  &--thin { box-shadow: 1px 1px 0 #1a1612, 2px 2px 0 #0b0a08, 2px 4px 8px rgba(0, 0, 0, 0.8); }

  // A sleeved deck has the square corners of its sleeves.
  &--sleeved { border-radius: 0; }

  // A riffle shuffle: the deck splits into two halves that fan out, then interleave back.
  &--shuffling {
    z-index: 5;
    animation: deck-settle 0.62s ease-in-out 2;
  }
}

.zone__riffle {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  overflow: hidden;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.75);
  pointer-events: none;

  &--left {
    transform-origin: 100% 100%;
    animation: riffle-left 0.62s ease-in-out 2;
  }

  &--right {
    transform-origin: 0% 100%;
    animation: riffle-right 0.62s ease-in-out 2;
    animation-delay: 0.03s;
  }
}

@keyframes riffle-left {
  0%, 100% { transform: none; }
  30% { transform: translate(-42%, -8%) rotate(-14deg); }
  55% { transform: translate(-36%, -4%) rotate(-6deg); }
  80% { transform: translate(-6%, 0) rotate(-1deg); }
}

@keyframes riffle-right {
  0%, 100% { transform: none; }
  30% { transform: translate(42%, -8%) rotate(14deg); }
  55% { transform: translate(36%, -4%) rotate(6deg); }
  80% { transform: translate(6%, 0) rotate(1deg); }
}

@keyframes deck-settle {
  0%, 100% { transform: none; }
  30% { transform: scale(0.94, 0.9); }
  85% { transform: scale(1.03, 0.98); }
}
</style>
