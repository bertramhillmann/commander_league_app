<template>
  <canvas ref="canvas" class="firestorm-foreground" aria-hidden="true" />
</template>

<script setup lang="ts">
// The near side of FirestormBackground: once in a while a few big, faint cinders
// blow past in front of the content, on the same diagonal wind. They are larger,
// faster and softer than the storm behind, and grow as they come closer, so the
// content reads as standing in the middle of it.
// Place it after the content in a positioned parent. Between gusts nothing runs.

type Cinder = {
  x: number
  y: number
  dx: number // unit travel direction
  dy: number
  speed: number
  size: number // glow diameter halfway through the flight
  strength: number // opacity: kept low, so they pass without drawing the eye
  color: number
  delay: number // seconds until it enters, so a gust is not one clump
  travelled: number
  distance: number // length of the whole flight
  phase: number
  wobbleFreq: number
  flickerFreq: number
}

const canvas = ref<HTMLCanvasElement | null>(null)

// The warm half of the storm's palette: gilt, flame, ember.
const COLORS: [number, number, number][] = [
  [243, 205, 138],
  [244, 148, 62],
  [226, 88, 48],
]

// The storm's wind: ~34° above horizontal, travelling up and to the right.
const BASE_ANGLE = (-34 * Math.PI) / 180
const ANGLE_JITTER = (8 * Math.PI) / 180
/** How far outside the canvas a cinder starts and ends: past its own glow. */
const MARGIN = 90
/** Seconds of calm between two gusts. */
const PAUSE_MIN = 0.6
const PAUSE_MAX = 2.5
/** Cinders in one gust. */
const GUST_MIN = 6
const GUST_MAX = 15

let ctx: CanvasRenderingContext2D | null = null
let sprites: HTMLCanvasElement[] = []
let cinders: Cinder[] = []
let width = 0
let height = 0
let rafId = 0
let timer: ReturnType<typeof setTimeout> | undefined
let observer: ResizeObserver | null = null
let lastTime = 0
let elapsed = 0

function between(min: number, max: number) {
  return min + Math.random() * (max - min)
}

/** The storm's cinder, with a wider out-of-focus glow (no white core: that is too loud up close). */
function makeSprite([r, g, b]: [number, number, number]) {
  const size = 128
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g2 = c.getContext('2d')!
  const grad = g2.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`)
  grad.addColorStop(0.1, `rgba(${r}, ${g}, ${b}, 0.95)`)
  grad.addColorStop(0.28, `rgba(${r}, ${g}, ${b}, 0.36)`)
  grad.addColorStop(0.6, `rgba(${r}, ${g}, ${b}, 0.08)`)
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
  g2.fillStyle = grad
  g2.fillRect(0, 0, size, size)
  return c
}

function makeCinder(delay: number): Cinder {
  const angle = BASE_ANGLE + between(-ANGLE_JITTER, ANGLE_JITTER)
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  // Every flight crosses the middle of the page, where the cards are: pick a
  // point there, then walk back against the wind to just outside the edge.
  const throughX = width * between(0.3, 0.7)
  const throughY = height * between(0.3, 0.8)
  const back = Math.min((throughX + MARGIN) / dx, (height + MARGIN - throughY) / -dy)
  const ahead = Math.min((width + MARGIN - throughX) / dx, (throughY + MARGIN) / -dy)
  return {
    x: throughX - dx * back,
    y: throughY - dy * back,
    dx,
    dy,
    // Scaled to the page, so a phone's short crossing is not over in a blink.
    speed: Math.max(width, 700) * between(0.2, 0.34),
    size: between(30, 76),
    strength: between(0.3, 0.6),
    color: Math.floor(Math.random() * COLORS.length),
    delay,
    travelled: 0,
    distance: back + ahead,
    phase: Math.random() * Math.PI * 2,
    wobbleFreq: between(1.5, 3.5),
    flickerFreq: between(6, 14),
  }
}

function launch() {
  if (!width || !height) return scheduleGust()
  const count = Math.floor(between(GUST_MIN, GUST_MAX + 1))
  cinders = Array.from({ length: count }, (_, i) => makeCinder(i * between(0.25, 0.9)))
  lastTime = 0
  rafId = requestAnimationFrame(frame)
}

function scheduleGust() {
  timer = setTimeout(launch, between(PAUSE_MIN, PAUSE_MAX) * 1000)
}

function drawCinder(c: Cinder, vx: number, vy: number) {
  if (!ctx) return
  // Comes closer on its way: the growth is what sells the depth.
  const flicker = 0.8 + 0.2 * Math.sin(elapsed * c.flickerFreq + c.phase)
  const size = c.size * (0.65 + 0.7 * (c.travelled / c.distance)) * (0.9 + 0.1 * flicker)
  const sprite = sprites[c.color]

  ctx.save()
  ctx.translate(c.x, c.y)
  ctx.rotate(Math.atan2(vy, vx))
  // Motion blur: a fainter glow trailing behind, drawn out along the flight.
  ctx.globalAlpha = 0.25 * c.strength * flicker
  ctx.drawImage(sprite, -size * 1.5, -size * 0.3, size * 1.9, size * 0.6)
  ctx.globalAlpha = c.strength * flicker
  ctx.drawImage(sprite, -size * 0.58, -size / 2, size * 1.16, size)
  ctx.restore()
}

function frame(now: number) {
  // Clamp dt so returning to a background tab does not teleport cinders.
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0
  lastTime = now
  elapsed += dt
  ctx?.clearRect(0, 0, width, height)

  for (const c of cinders) {
    if (c.delay > 0) {
      c.delay -= dt
      continue
    }
    // Sideways flutter perpendicular to the travel direction.
    const wobble = Math.sin(elapsed * c.wobbleFreq + c.phase) * 0.22
    const vx = (c.dx - c.dy * wobble) * c.speed
    const vy = (c.dy + c.dx * wobble) * c.speed
    c.x += vx * dt
    c.y += vy * dt
    c.travelled += c.speed * dt
    drawCinder(c, vx, vy)
  }
  cinders = cinders.filter((c) => c.travelled < c.distance)

  if (cinders.length) {
    rafId = requestAnimationFrame(frame)
  } else {
    ctx?.clearRect(0, 0, width, height)
    scheduleGust()
  }
}

// The page grows and shrinks with its content, not only with the window.
function resize() {
  const el = canvas.value
  if (!el) return
  // Everything here is soft: full retina resolution would not show.
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
  width = el.clientWidth
  height = el.clientHeight
  el.width = Math.round(width * dpr)
  el.height = Math.round(height * dpr)
  ctx = el.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
}

onMounted(() => {
  if (!canvas.value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  sprites = COLORS.map(makeSprite)
  resize()
  observer = new ResizeObserver(resize)
  observer.observe(canvas.value)
  scheduleGust()
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  cancelAnimationFrame(rafId)
  observer?.disconnect()
  cinders = []
  ctx = null
})
</script>

<style lang="scss" scoped>
.firestorm-foreground {
  position: absolute;
  inset: 0;
  // Above the page's content (z-index 1), never in the way of a click.
  z-index: 2;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
</style>
