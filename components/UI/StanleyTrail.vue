<template>
  <!-- THE STANLEY PARABLE (composables/unlocks/useStanley): a yellow line through the cards of the player's own
       cardpool, from the ringed card to the starred one. Drawn over the page, it takes no clicks. -->
  <svg v-if="points.length" class="stanley-trail" aria-hidden="true">
    <polyline v-if="done.length > 1" class="stanley-trail__done" :points="line(done)" />
    <polyline class="stanley-trail__glow" :points="line(ahead)" />
    <polyline class="stanley-trail__line" :points="line(ahead)" />
    <circle v-for="(point, index) in ahead" :key="index" class="stanley-trail__dot" :cx="point.x" :cy="point.y" r="4" />
    <circle v-if="!started" class="stanley-trail__start" :cx="points[0]!.x" :cy="points[0]!.y" r="16" />
    <path class="stanley-trail__goal" :d="star(points.at(-1)!)" />
  </svg>
</template>

<script setup lang="ts">
import { stanleyFollowed, stanleyStrayed, stanleyTrail } from '~/composables/unlocks/useStanley'
import { trailPath, type TrailTile } from '~/utils/stanley'

type Point = { x: number, y: number }

/** How long the cards may take to show after the tab opened. */
const WAIT_MS = 10_000
/** Fewer cards than this on the screen: no line (the story ends). */
const FEWEST = 4

const path = shallowRef<string[]>([])
const points = shallowRef<Point[]>([])
/** The card of the path under the pointer; -1 before it reached the first. */
const at = ref(-1)
const started = computed(() => at.value >= 0)
const done = computed(() => points.value.slice(0, Math.max(0, at.value) + 1))
const ahead = computed(() => points.value.slice(Math.max(0, at.value)))

const line = (list: Point[]) => list.map(point => `${point.x},${point.y}`).join(' ')
function star({ x, y }: Point) {
  const corners = Array.from({ length: 10 }, (_, index) => {
    const radius = index % 2 ? 7 : 16
    const angle = -Math.PI / 2 + (index * Math.PI) / 5
    return `${(x + radius * Math.cos(angle)).toFixed(1)},${(y + radius * Math.sin(angle)).toFixed(1)}`
  })
  return `M${corners.join('L')}Z`
}

/** The own cardpool's grid (components/players/CardpoolPanel → CardpoolGrid). */
const grid = () => document.querySelector<HTMLElement>('ul.cardpool__grid')
const tileOf = (id: string) => grid()?.querySelector<HTMLElement>(`[data-card-key="${CSS.escape(id)}"]`) ?? null

/** The cards whose middle is on the screen and not covered (by the chat window, a menu …), by row and column. */
function tilesOnScreen(): TrailTile[] {
  const root = grid()
  if (!root) return []
  const found: { id: string, top: number, left: number }[] = []
  for (const element of root.querySelectorAll<HTMLElement>('[data-card-key]')) {
    const box = element.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) continue
    if (!element.contains(document.elementFromPoint(x, y))) continue
    found.push({ id: element.getAttribute('data-card-key')!, top: box.top, left: box.left })
  }
  const rows = [...new Set(found.map(tile => Math.round(tile.top)))].sort((a, b) => a - b)
  const columns = [...new Set(found.map(tile => Math.round(tile.left)))].sort((a, b) => a - b)
  return found.map(tile => ({ id: tile.id, row: rows.indexOf(Math.round(tile.top)), column: columns.indexOf(Math.round(tile.left)) }))
}

let frame = 0
let waiting: ReturnType<typeof setInterval> | undefined

/** Where the path's cards are now (the page scrolls, the window changes size). */
function place() {
  frame = requestAnimationFrame(place)
  const next: Point[] = []
  for (const id of path.value) {
    const box = tileOf(id)?.getBoundingClientRect()
    if (!box) continue
    next.push({ x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) })
  }
  const before = points.value
  if (next.length !== before.length || next.some((point, index) => point.x !== before[index]!.x || point.y !== before[index]!.y)) points.value = next
}

function touched(event: PointerEvent) {
  const id = (event.target as Element | null)?.closest?.('[data-card-key]')?.getAttribute('data-card-key')
  if (!id || !grid()?.contains(event.target as Node)) return
  const list = path.value
  // Finding the start may cross any card.
  if (at.value < 0) {
    if (id === list[0]) at.value = 0
    return
  }
  if (id === list[at.value] || id === list[at.value - 1]) return
  if (id !== list[at.value + 1]) return stop(stanleyStrayed)
  at.value++
  if (at.value === list.length - 1) stop(stanleyFollowed)
}

function stop(then?: () => void) {
  cancelAnimationFrame(frame)
  clearInterval(waiting)
  document.removeEventListener('pointerover', touched, true)
  path.value = []
  points.value = []
  at.value = -1
  then?.()
}

function draw() {
  const since = Date.now()
  waiting = setInterval(() => {
    const tiles = tilesOnScreen()
    if (tiles.length < FEWEST && Date.now() - since < WAIT_MS) return
    clearInterval(waiting)
    const found = tiles.length >= FEWEST ? trailPath(tiles) : []
    if (found.length < FEWEST) return stop(stanleyStrayed)
    path.value = found
    at.value = -1
    document.addEventListener('pointerover', touched, true)
    place()
  }, 400)
}

watch(stanleyTrail, (shown) => {
  stop()
  if (shown) draw()
})

onBeforeUnmount(() => stop())
</script>

<style lang="scss" scoped>
.stanley-trail {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  z-index: 20;
  pointer-events: none;
  overflow: visible;

  polyline {
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  &__glow {
    stroke: rgba(255, 214, 10, 0.35);
    stroke-width: 14;
    filter: blur(3px);
  }

  &__line {
    stroke: #ffd60a;
    stroke-width: 4;
    stroke-dasharray: 14 8;
    animation: stanley-march 1.2s linear infinite;
  }

  &__done {
    stroke: rgba(255, 244, 190, 0.45);
    stroke-width: 3;
  }

  &__dot {
    fill: #ffd60a;
  }

  &__start {
    fill: none;
    stroke: #ffd60a;
    stroke-width: 3;
    transform-box: fill-box;
    transform-origin: center;
    animation: stanley-pulse 1.4s ease-in-out infinite;
  }

  &__goal {
    fill: #ffd60a;
    stroke: #7a5b00;
    stroke-width: 1.5;
  }
}

@keyframes stanley-march {
  to { stroke-dashoffset: -22; }
}

@keyframes stanley-pulse {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.35); opacity: 0.55; }
}
</style>
