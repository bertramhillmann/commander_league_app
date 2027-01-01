<script setup lang="ts">
import { attackDamage, type TableArea, type TableCard, type TablePlayer } from '~/utils/play'

const { displayName } = usePlayerNames()

// Attacking creatures, drawn over the table: an arrow from each into the battlefield of the
// player it attacks, with the damage it would deal at the tip and, beside them, what all of
// them together would deal that player. Lies in the table's world, so it zooms and pans with
// it; positions come from the cards and battlefields as they lie on the page.
// aiming: your creatures waiting for A's click on another player's battlefield.
const props = defineProps<{
  attacks: Record<string, string>
  aiming: string[] | null
  cards: TableCard[]
  areas: TableArea[]
  players: TablePlayer[]
  you: string
}>()
const emit = defineEmits<{ attack: [target: string], cancel: [] }>()

type Arrow = { id: string, target: string, you: boolean, x1: number, y1: number, x2: number, y2: number, bx: number, by: number, damage: number | null }
type Total = { target: string, name: string, you: boolean, x: number, y: number, damage: number, unknown: boolean }
type Aim = { id: string, x1: number, y1: number, x2: number, y2: number }
type Layout = { width: number, height: number, r: number, arrows: Arrow[], totals: Total[], aims: Aim[], aimBox?: { x: number, y: number, w: number, h: number } }

const root = ref<SVGSVGElement>()
const layout = shallowRef<Layout>()
let layoutKey = ''
// Each viewer's own choice: a click on a total hides every number, a click on an arrow brings them back.
const numbersHidden = ref(false)
watch(() => Object.keys(props.attacks).length, (count) => { if (!count) numbersHidden.value = false })

// While aiming: where the pointer is, and the player whose battlefield it is over, if it can be attacked.
const aimPoint = ref<{ x: number, y: number }>()
const aimTarget = ref<string>()

type Box = { left: number, top: number, right: number, bottom: number, w: number, h: number, cx: number, cy: number }
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const round = (value: number) => Math.round(value * 10) / 10

// Where a line from a box's middle towards a point leaves the box.
function edgePoint(box: Box, x: number, y: number) {
  const dx = x - box.cx
  const dy = y - box.cy
  const t = Math.min(dx ? box.w / 2 / Math.abs(dx) : Infinity, dy ? box.h / 2 / Math.abs(dy) : Infinity, 1)
  return { x: box.cx + dx * t, y: box.cy + dy * t }
}

function attackable(key: string | undefined) {
  return Boolean(key) && key !== props.you && props.players.some(player => player.key === key && !player.conceded)
}
function seatAt(x: number, y: number) {
  return document.elementFromPoint(x, y)?.closest<HTMLElement>('.seat[data-seat]')?.dataset.seat
}

function measure() {
  const world = root.value?.parentElement
  if (!world?.offsetWidth) return
  const frame = world.getBoundingClientRect()
  const scale = frame.width / world.offsetWidth
  const toWorld = (rect: DOMRect): Box => {
    const left = (rect.left - frame.left) / scale
    const top = (rect.top - frame.top) / scale
    const w = rect.width / scale
    const h = rect.height / scale
    return { left, top, right: left + w, bottom: top + h, w, h, cx: left + w / 2, cy: top + h / 2 }
  }
  const cardBox = (id: string) => {
    const holder = world.querySelector<HTMLElement>(`.seat__card[data-card-id="${CSS.escape(id)}"]`)
    const el = holder?.firstElementChild ?? holder
    return el ? toWorld(el.getBoundingClientRect()) : undefined
  }
  const areaOf = (key: string) => world.querySelector<HTMLElement>(`.seat[data-seat="${CSS.escape(key)}"] .seat__area`)
  // Badges keep a readable size on screen, within reason, however far the table is zoomed.
  const r = 15 * clamp(1 / scale, 0.8, 2.2)
  const cardsById = new Map(props.cards.map(card => [card.id, card]))

  // A card's size on its battlefield in percent, as the seat measures it, for the areas it lies in.
  const sizes = new Map<string, { w: number, h: number } | undefined>()
  const sizeOn = (key: string) => {
    if (!sizes.has(key)) {
      const area = areaOf(key)
      const probe = area?.querySelector<HTMLElement>('.seat__probe')
      sizes.set(key, area?.offsetWidth && area.offsetHeight && probe ? { w: probe.offsetWidth / area.offsetWidth * 100, h: probe.offsetHeight / area.offsetHeight * 100 } : undefined)
    }
    return sizes.get(key)
  }

  const groups = new Map<string, { field: Box, across: boolean, items: Array<{ id: string, card: Box, x: number, y: number, damage: number | null }> }>()
  for (const [id, target] of Object.entries(props.attacks)) {
    const card = cardsById.get(id)
    const areaEl = areaOf(target)
    const box = card?.zone === 'battlefield' ? cardBox(id) : undefined
    if (!card || !areaEl || !box) continue
    const field = toWorld(areaEl.getBoundingClientRect())
    const ownEl = areaOf(card.controller)
    const own = ownEl ? toWorld(ownEl.getBoundingClientRect()) : box
    const group = groups.get(target) ?? { field, across: box.cy < field.top || box.cy > field.bottom, items: [] }
    groups.set(target, group)
    // The tip sits on the edge between the two battlefields: midway across the seam between the
    // attacker's and the defender's, on the defender's side facing the creature.
    const seam = (near: number, far: number) => (near + far) / 2
    const edgeY = box.cy < field.top ? seam(Math.min(own.bottom, field.top), field.top) : seam(Math.max(own.top, field.bottom), field.bottom)
    const edgeX = box.cx < field.left ? seam(Math.min(own.right, field.left), field.left) : seam(Math.max(own.left, field.right), field.right)
    group.items.push({
      id, card: box,
      x: group.across ? clamp(box.cx, field.left + r * 2, field.right - r * 2) : edgeX,
      y: group.across ? edgeY : clamp(box.cy, field.top + r * 2, field.bottom - r * 2),
      damage: attackDamage(card, props.areas.filter(area => area.owner === card.controller), sizeOn(card.controller)),
    })
  }

  const arrows: Arrow[] = []
  const totals: Total[] = []
  for (const [target, { field, across, items }] of groups) {
    // Tips close together move apart along the battlefield's edge, so every number can be read.
    const axis = across ? 'x' : 'y'
    const low = across ? field.left + r * 2 : field.top + r * 2
    const high = across ? field.right - r * 2 : field.bottom - r * 2
    const gap = r * 2.7
    items.sort((a, b) => a[axis] - b[axis])
    for (let index = 1; index < items.length; index++) items[index]![axis] = Math.max(items[index]![axis], items[index - 1]![axis] + gap)
    const overflow = items.at(-1)![axis] - high
    if (overflow > 0) for (const item of items) item[axis] = Math.max(low, item[axis] - overflow)

    const mine = target === props.you
    for (const item of items) {
      const start = edgePoint(item.card, item.x, item.y)
      const dx = item.x - start.x
      const dy = item.y - start.y
      const length = Math.hypot(dx, dy) || 1
      // The arrow stops short of the number at its tip.
      const stop = numbersHidden.value ? 0 : r + 3
      arrows.push({
        id: item.id, target, you: mine,
        x1: round(start.x), y1: round(start.y),
        x2: round(item.x - dx / length * stop), y2: round(item.y - dy / length * stop),
        bx: round(item.x), by: round(item.y), damage: item.damage,
      })
    }
    // The total sits beside the tips, on whichever side has room.
    const first = items[0]!
    const last = items.at(-1)!
    const before = first[axis] - r * 3.4
    const spot = before - r * 1.6 >= (across ? field.left : field.top) ? before : last[axis] + r * 3.4
    const player = props.players.find(entry => entry.key === target)
    totals.push({
      target, you: mine, name: displayName(player?.name ?? target),
      x: round(across ? spot : first.x), y: round(across ? first.y : spot),
      damage: items.reduce((sum, item) => sum + (item.damage ?? 0), 0),
      unknown: items.some(item => item.damage === null),
    })
  }

  // A line from each creature waiting to attack to the pointer.
  const aims: Aim[] = []
  let aimBox: Layout['aimBox']
  const point = aimPoint.value
  if (props.aiming?.length && point) {
    const x = (point.x - frame.left) / scale
    const y = (point.y - frame.top) / scale
    for (const id of props.aiming) {
      const box = cardBox(id)
      if (!box) continue
      const start = edgePoint(box, x, y)
      aims.push({ id, x1: round(start.x), y1: round(start.y), x2: round(x), y2: round(y) })
    }
    const areaEl = aimTarget.value && areaOf(aimTarget.value)
    if (areaEl) {
      const field = toWorld(areaEl.getBoundingClientRect())
      aimBox = { x: round(field.left), y: round(field.top), w: round(field.w), h: round(field.h) }
    }
  }

  const next: Layout = { width: world.offsetWidth, height: world.offsetHeight, r: round(r), arrows, totals, aims, aimBox }
  const key = JSON.stringify(next)
  if (key === layoutKey) return
  layoutKey = key
  layout.value = next
}

// Cards glide, the table zooms, seats change: while anything is drawn, it is measured every frame.
let frameId = 0
function tick() {
  measure()
  frameId = requestAnimationFrame(tick)
}
const active = computed(() => Object.keys(props.attacks).length > 0 || Boolean(props.aiming?.length))
watch([active, numbersHidden], ([on]) => {
  cancelAnimationFrame(frameId)
  if (on) frameId = requestAnimationFrame(tick)
  else {
    layout.value = undefined
    layoutKey = ''
  }
}, { immediate: true })

// ── Aiming: the next click picks the player to attack ───────────────────────

function trackAim(event: PointerEvent) {
  aimPoint.value = { x: event.clientX, y: event.clientY }
  const seat = seatAt(event.clientX, event.clientY)
  aimTarget.value = attackable(seat) ? seat : undefined
}
// Nothing else on the page reacts to the click that picks the player (no menu, no drag, no pan).
function swallow(event: Event) {
  event.stopPropagation()
  event.preventDefault()
}
function pick(event: MouseEvent) {
  swallow(event)
  const seat = seatAt(event.clientX, event.clientY)
  if (attackable(seat)) emit('attack', seat!)
  else emit('cancel')
}
function abort(event: MouseEvent) {
  swallow(event)
  emit('cancel')
}
function listen(on: boolean) {
  const method = on ? 'addEventListener' : 'removeEventListener'
  window[method]('pointermove', trackAim as EventListener, { capture: true })
  window[method]('pointerdown', swallow, { capture: true })
  window[method]('mousedown', swallow, { capture: true })
  window[method]('click', pick as EventListener, { capture: true })
  window[method]('contextmenu', abort as EventListener, { capture: true })
}
watch(() => Boolean(props.aiming?.length), (on, was) => {
  if (on === was) return
  listen(on)
  if (!on) {
    aimPoint.value = undefined
    aimTarget.value = undefined
  }
}, { immediate: true })
onBeforeUnmount(() => {
  cancelAnimationFrame(frameId)
  if (props.aiming?.length) listen(false)
})

function totalTitle(total: Total) {
  return `${total.damage}${total.unknown ? ' and more' : ''} damage to ${total.name} if nothing blocks · click to hide the numbers`
}
</script>

<template>
  <svg
    ref="root" class="attack-layer" :class="{ 'attack-layer--aiming': aiming?.length }"
    :viewBox="layout ? `0 0 ${layout.width} ${layout.height}` : undefined"
    :style="{ '--r': `${layout?.r ?? 15}px` }" aria-hidden="true"
  >
    <defs>
      <marker id="attack-head" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
        <path d="M0 0 10 5 0 10z" class="attack-layer__head" />
      </marker>
      <marker id="attack-head-you" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
        <path d="M0 0 10 5 0 10z" class="attack-layer__head attack-layer__head--you" />
      </marker>
    </defs>
    <template v-if="layout">
      <rect
        v-if="layout.aimBox" class="attack-layer__target"
        :x="layout.aimBox.x" :y="layout.aimBox.y" :width="layout.aimBox.w" :height="layout.aimBox.h" rx="6"
      />
      <g v-for="arrow in layout.arrows" :key="arrow.id" class="attack-arrow" :class="{ 'attack-arrow--you': arrow.you }">
        <line
          class="attack-arrow__line" :x1="arrow.x1" :y1="arrow.y1" :x2="arrow.x2" :y2="arrow.y2"
          :stroke-width="layout.r * (arrow.you ? 0.42 : 0.3)" :marker-end="`url(#${arrow.you ? 'attack-head-you' : 'attack-head'})`"
        />
        <!-- With the numbers hidden, a click on any arrow brings them back. -->
        <line
          v-if="numbersHidden" class="attack-arrow__hit" :x1="arrow.x1" :y1="arrow.y1" :x2="arrow.bx" :y2="arrow.by"
          :stroke-width="layout.r * 1.1" @click.stop="numbersHidden = false"
        >
          <title>Show the damage numbers</title>
        </line>
      </g>
      <!-- The numbers after every arrow, so no arrow crosses one. -->
      <template v-if="!numbersHidden">
        <g
          v-for="arrow in layout.arrows" :key="arrow.id" class="attack-badge" :class="{ 'attack-badge--you': arrow.you }"
          :transform="`translate(${arrow.bx} ${arrow.by})`"
        >
          <circle :r="layout.r" />
          <text dy="0.36em" :font-size="layout.r * 1.15">{{ arrow.damage ?? '?' }}</text>
        </g>
      </template>
      <template v-if="!numbersHidden">
        <g
          v-for="total in layout.totals" :key="total.target" class="attack-total" :class="{ 'attack-total--you': total.you }"
          :transform="`translate(${total.x} ${total.y})`" @click.stop="numbersHidden = true"
        >
          <title>{{ totalTitle(total) }}</title>
          <rect :x="-layout.r * 1.6" :y="-layout.r * 1.35" :width="layout.r * 3.2" :height="layout.r * 2.7" :rx="layout.r * 0.45" />
          <text dy="0.36em" :font-size="layout.r * 1.55">{{ total.damage }}{{ total.unknown ? '+' : '' }}</text>
        </g>
      </template>
      <line
        v-for="aim in layout.aims" :key="aim.id" class="attack-aim" :class="{ 'attack-aim--on': layout.aimBox }"
        :x1="aim.x1" :y1="aim.y1" :x2="aim.x2" :y2="aim.y2" :stroke-width="layout.r * 0.28" marker-end="url(#attack-head)"
      />
    </template>
  </svg>
</template>

<style scoped lang="scss">
// Over the cards, under a log locked onto the table. Only the numbers and, with them hidden, the
// arrows catch the pointer.
.attack-layer {
  position: absolute;
  inset: 0;
  z-index: 55;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.attack-layer__head {
  fill: #ff9440;

  &--you { fill: #ff5a4d; }
}

// Attacking another player: an ember arrow, a little see-through. Attacking you: solid red and
// thicker, glowing.
.attack-arrow {
  opacity: 0.8;

  &--you { opacity: 1; }
}

.attack-arrow__line {
  stroke: #ff9440;
  stroke-linecap: round;
  filter: drop-shadow(0 0 3px rgba(0, 0, 0, 0.85));

  .attack-arrow--you & {
    stroke: #ff5a4d;
    filter: drop-shadow(0 0 3px rgba(0, 0, 0, 0.85)) drop-shadow(0 0 10px rgba(#ff3b2f, 0.8));
  }
}

.attack-arrow__hit {
  stroke: transparent;
  stroke-linecap: round;
  pointer-events: stroke;
  cursor: pointer;
}

.attack-badge {
  circle {
    fill: #1b1512;
    stroke: #ff9440;
    stroke-width: 2.5;
    filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.8));
  }

  text {
    fill: #fff1e0;
    font-family: $font-family-ui;
    font-weight: $font-weight-bold;
    text-anchor: middle;
  }

  &--you circle {
    fill: #3a0f0c;
    stroke: #ff5a4d;
    stroke-width: 3;
  }
}

.attack-total {
  pointer-events: auto;
  cursor: pointer;

  rect {
    fill: rgba(#1b1512, 0.92);
    stroke: #ff9440;
    stroke-width: 3;
    filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.85));
    transition: stroke 0.15s ease;
  }

  text {
    fill: #ffd9ae;
    font-family: $font-family-ui;
    font-weight: $font-weight-bold;
    text-anchor: middle;
  }

  &--you rect {
    fill: rgba(#4a120d, 0.95);
    stroke: #ff5a4d;
    stroke-width: 4;
    filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.85)) drop-shadow(0 0 12px rgba(#ff3b2f, 0.75));
  }

  &--you text { fill: #fff; }

  &:hover rect { stroke: $color-accent-light; }
}

// Waiting for the click: dashed lines from the creatures to the pointer, solid once over a
// player who can be attacked, whose battlefield is outlined.
.attack-aim {
  stroke: rgba(#ff9440, 0.75);
  stroke-dasharray: 10 8;
  stroke-linecap: round;
  filter: drop-shadow(0 0 3px rgba(0, 0, 0, 0.85));
  animation: attack-aim-march 0.6s linear infinite;

  &--on {
    stroke: #ff9440;
    stroke-dasharray: none;
  }
}

.attack-layer__target {
  fill: rgba(#ff5a4d, 0.08);
  stroke: rgba(#ff5a4d, 0.85);
  stroke-width: 3;
  stroke-dasharray: 14 8;
}

@keyframes attack-aim-march {
  to { stroke-dashoffset: -18; }
}

@media (prefers-reduced-motion: reduce) {
  .attack-aim { animation: none; }
}
</style>
