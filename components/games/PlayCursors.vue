<script setup lang="ts">
import { CARD_BACK_IMAGE, type CursorDrag, type CursorSpot, type TableCard, type TablePlayer } from '~/utils/play'

const { displayName } = usePlayerNames()

// The other players' pointers, and the cards they drag, drawn over the table.
const props = defineProps<{
  players: TablePlayer[]
  you: string
  cards: TableCard[]
  viewport?: HTMLElement
}>()
// The cards others hold right now, or let go of a moment ago: they stay dimmed where they
// lie, and land without gliding, since everyone just watched them travel.
const emit = defineEmits<{ lifted: [ids: ReadonlySet<string>] }>()

const COLORS = ['#4fc3f7', '#ff8a65', '#9ccc65', '#ba68c8', '#ffd54f', '#f06292']
// How quickly a cursor catches up with the latest position, in ms; updates arrive every 50 ms.
const SMOOTHING = 45
// A pointer that has not moved for this long fades, and later disappears.
const IDLE = 10_000
const GONE = 60_000
// How long a dropped card keeps landing without a glide, waiting for the table to move it.
const LINGER = 1500

type Remote = { spot: CursorSpot, drag?: CursorDrag, at: number, x: number, y: number, placed: boolean }
// Positions change many times a second, so they live outside Vue and go straight to the elements.
const remotes = new Map<string, Remote>()
const lingering = new Map<string, ReturnType<typeof setTimeout>>()
const elements = new Map<string, HTMLElement>()
const drawn = shallowRef<Array<{ key: string, dragId?: string, dragging: boolean }>>([])
let lifted = ''

const shown = computed(() => drawn.value.flatMap(({ key, dragId, dragging }) => {
  const index = props.players.findIndex(player => player.key === key)
  const player = props.players[index]
  if (!player) return []
  // A card shows its face only where you could see it anyway.
  const card = dragId ? props.cards.find(entry => entry.id === dragId) : undefined
  const open = card && !card.faceDown ? card : undefined
  const face = open && (open.transformed ? open.backImage : open.image)
  return [{
    key,
    name: player.name,
    color: COLORS[index % COLORS.length],
    ghost: dragging ? { image: face || (open?.name ? undefined : CARD_BACK_IMAGE), name: open?.name } : undefined,
  }]
}))

function sync() {
  const next = [...remotes].map(([key, remote]) => ({ key, dragId: remote.drag?.id, dragging: Boolean(remote.drag) }))
  if (JSON.stringify(next) !== JSON.stringify(drawn.value)) drawn.value = next
  const ids = new Set([...remotes.values()].flatMap(remote => remote.drag?.id ? [remote.drag.id] : []))
  for (const id of lingering.keys()) ids.add(id)
  const signature = [...ids].sort().join()
  if (signature === lifted) return
  lifted = signature
  emit('lifted', ids)
}

function linger(id: string) {
  clearTimeout(lingering.get(id))
  lingering.set(id, setTimeout(() => {
    lingering.delete(id)
    sync()
  }, LINGER))
}

function receive({ player, spot, drag }: { player: string, spot: CursorSpot | null, drag?: CursorDrag }) {
  if (player === props.you) return
  const remote = remotes.get(player)
  const held = remote?.drag?.id
  if (!spot) remotes.delete(player)
  else if (remote) Object.assign(remote, { spot, drag, at: Date.now() })
  else remotes.set(player, { spot, drag, at: Date.now(), x: 0, y: 0, placed: false })
  if (held && held !== drag?.id) linger(held)
  sync()
  start()
}

function clear() {
  remotes.clear()
  for (const timer of lingering.values()) clearTimeout(timer)
  lingering.clear()
  sync()
}

defineExpose({ receive, clear })

// Where a spot is on your screen right now, with your zoom, and how big a card is drawn there.
function locate(spot: CursorSpot) {
  const viewport = props.viewport
  if (!viewport) return undefined
  const seat = spot.seat ? viewport.querySelector(`[data-seat="${CSS.escape(spot.seat)}"]`) : undefined
  if ('zone' in spot) {
    const target = spot.zone === 'stack'
      ? document.querySelector('.stack-rail') ?? document.querySelector('[data-cursor-stack]')
      : seat?.querySelector(`[data-zone="${spot.zone}"]`)
    const bounds = target?.getBoundingClientRect()
    if (!bounds?.width) return undefined
    const probe = viewport.querySelector('.seat__probe')?.getBoundingClientRect()
    const width = (probe?.width || 63) * 0.8
    return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2, width, height: width * 1.397, flip: false }
  }
  const area = seat?.querySelector<HTMLElement>('.seat__area')
  const bounds = area?.getBoundingClientRect()
  if (!area || !bounds?.width) return undefined
  const flip = area.classList.contains('seat__area--mirrored')
  const probe = area.querySelector('.seat__probe')?.getBoundingClientRect()
  const width = probe?.width || 63
  return {
    x: bounds.left + spot.x / 100 * bounds.width,
    y: flip ? bounds.bottom - spot.y / 100 * bounds.height : bounds.top + spot.y / 100 * bounds.height,
    width,
    height: probe?.height || width * 1.397,
    flip,
  }
}

let frame = 0
let lastFrame = 0
function start() {
  if (frame || !remotes.size || !import.meta.client) return
  lastFrame = performance.now()
  frame = requestAnimationFrame(tick)
}

function tick(time: number) {
  frame = 0
  const step = 1 - Math.exp(-Math.min(100, time - lastFrame) / SMOOTHING)
  lastFrame = time
  const now = Date.now()
  let changed = false
  // Every position is measured before any cursor moves, so the page lays out once a frame.
  const placed: Array<{ remote: Remote, el: HTMLElement, spot: ReturnType<typeof locate> }> = []
  for (const [key, remote] of remotes) {
    if (now - remote.at > GONE) {
      remotes.delete(key)
      if (remote.drag?.id) linger(remote.drag.id)
      changed = true
      continue
    }
    const el = elements.get(key)
    if (el) placed.push({ remote, el, spot: locate(remote.spot) })
  }
  for (const { remote, el, spot } of placed) {
    if (!spot) {
      delete el.dataset.placed
      remote.placed = false
      continue
    }
    // A cursor that just appeared starts where it is; after that it glides between updates.
    if (remote.placed) {
      remote.x += (spot.x - remote.x) * step
      remote.y += (spot.y - remote.y) * step
    } else {
      remote.x = spot.x
      remote.y = spot.y
      remote.placed = true
    }
    el.dataset.placed = ''
    if (now - remote.at > IDLE && !remote.drag) el.dataset.idle = ''
    else delete el.dataset.idle
    el.style.transform = `translate3d(${remote.x.toFixed(1)}px, ${remote.y.toFixed(1)}px, 0)`
    if (remote.drag) {
      // Held where the player holds it: what lies under their cursor lies under this one.
      const gy = spot.flip ? 1 - remote.drag.gy : remote.drag.gy
      el.style.setProperty('--card-w', `${spot.width}px`)
      el.style.setProperty('--card-h', `${spot.height}px`)
      el.style.setProperty('--grab-x', `${(-remote.drag.gx * spot.width).toFixed(1)}px`)
      el.style.setProperty('--grab-y', `${(-gy * spot.height).toFixed(1)}px`)
    }
  }
  if (changed) sync()
  if (remotes.size) frame = requestAnimationFrame(tick)
}

function bind(key: string, el: unknown) {
  if (el instanceof HTMLElement) elements.set(key, el)
  else elements.delete(key)
}

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  for (const timer of lingering.values()) clearTimeout(timer)
})
</script>

<template>
  <div class="play-cursors" aria-hidden="true">
    <div
      v-for="cursor in shown" :key="cursor.key" :ref="el => bind(cursor.key, el)"
      class="play-cursor" :style="{ '--cursor': cursor.color }"
    >
      <span v-if="cursor.ghost" class="play-cursor__card">
        <img v-if="cursor.ghost.image" :src="cursor.ghost.image" alt="" draggable="false">
        <span v-else class="play-cursor__plate">{{ cursor.ghost.name }}</span>
      </span>
      <svg class="play-cursor__arrow" viewBox="0 0 16 22" width="16" height="22">
        <path d="M1 1 L1 17 L5.2 13.2 L8.2 20.4 L11 19.2 L8 12.2 L14 12.2 Z" />
      </svg>
      <span class="play-cursor__name">{{ displayName(cursor.name) }}</span>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.play-cursors {
  position: fixed;
  inset: 0;
  z-index: 42;
  overflow: hidden;
  pointer-events: none;
}

.play-cursor {
  position: absolute;
  top: 0;
  left: 0;
  visibility: hidden;
  opacity: 1;
  transition: opacity 0.4s ease;
  will-change: transform;

  &[data-placed] { visibility: visible; }
  &[data-idle] { opacity: 0.3; }
}

.play-cursor__arrow {
  position: relative;
  display: block;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.7));

  path {
    fill: var(--cursor);
    stroke: #fff;
    stroke-width: 1.3;
    stroke-linejoin: round;
  }
}

.play-cursor__name {
  position: absolute;
  top: 18px;
  left: 12px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--cursor);
  color: #111;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  white-space: nowrap;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
}

// The card lifted a little off the table, at the size cards are drawn where it is.
.play-cursor__card {
  position: absolute;
  top: var(--grab-y, 0);
  left: var(--grab-x, 0);
  width: var(--card-w, 63px);
  height: var(--card-h, 88px);
  overflow: hidden;
  border-radius: 4.75% / 3.5%;
  background: #1b1b22;
  box-shadow: 0 0 0 2px var(--cursor), 0 14px 24px -6px rgba(0, 0, 0, 0.85);
  transform: scale(1.04);
  transition: width 0.15s ease, height 0.15s ease, top 0.15s ease, left 0.15s ease;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.play-cursor__plate {
  display: grid;
  place-items: center;
  height: 100%;
  padding: 6px;
  color: #eee;
  font-size: 10px;
  text-align: center;
}
</style>
