<template>
  <div ref="root" class="podium-embers" aria-hidden="true">
    <div class="podium-embers__glow" />
    <canvas ref="canvas" class="podium-embers__canvas" />
  </div>
</template>

<script setup lang="ts">
// Embers and cinders bursting outward from behind the podium cards: a sibling
// of FirestormBackground, but instead of one diagonal wind every spark is born
// under the cards and flies radially away from the podium's centre. The cards
// are opaque, so a spark only shows once it clears their edge.
// The parent must be positioned; this layer extends past it on all sides
// (see `inset` below), so the parent's own content needs a higher z-index.

type SparkKind = 'streak' | 'dot' | 'cinder'

type Spark = {
  x: number
  y: number
  dx: number
  dy: number
  speed: number
  size: number
  depth: number
  color: number
  life: number
  maxLife: number
  phase: number
  wobbleFreq: number
  flickerFreq: number
  kind: SparkKind
}

const root = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)

// Hotter, redder palette than the login storm: white-hot → gilt → flame → ember → deep red.
const COLORS: [number, number, number][] = [
  [255, 240, 214],
  [243, 190, 110],
  [244, 128, 52],
  [214, 72, 44],
  [160, 34, 28],
]
const COLOR_WEIGHTS = [0.08, 0.17, 0.3, 0.27, 0.18]

// Global multiplier on how fast sparks radiate outward.
const SPEED_SCALE = 0.7

// Must match the CSS inset: how far the canvas reaches past the podium.
const PAD_X = 260
const PAD_TOP = 170
const PAD_BOTTOM = 120

let ctx: CanvasRenderingContext2D | null = null
let sparks: Spark[] = []
let sprites: HTMLCanvasElement[] = []
let width = 0
let height = 0
let rafId = 0
let lastTime = 0
let elapsed = 0
let reducedMotion = false
let visible = true
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null

function pickColor() {
  let r = Math.random()
  for (let i = 0; i < COLOR_WEIGHTS.length; i++) {
    r -= COLOR_WEIGHTS[i]
    if (r <= 0) return i
  }
  return COLOR_WEIGHTS.length - 1
}

function makeSprite([r, g, b]: [number, number, number]) {
  const size = 64
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g2 = c.getContext('2d')!
  const grad = g2.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255, 246, 228, 1)')
  grad.addColorStop(0.18, `rgba(${r}, ${g}, ${b}, 0.9)`)
  grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.25)`)
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
  g2.fillStyle = grad
  g2.fillRect(0, 0, size, size)
  return c
}

function pickKind(): SparkKind {
  const r = Math.random()
  if (r < 0.22) return 'cinder'
  if (r < 0.72) return 'dot'
  return 'streak'
}

function resetSpark(s: Spark, initial: boolean) {
  s.kind = pickKind()
  s.depth = Math.random()
  s.color = pickColor()
  s.phase = Math.random() * Math.PI * 2
  s.wobbleFreq = 1.5 + Math.random() * 3
  s.flickerFreq = 6 + Math.random() * 14

  // Born somewhere behind the cards (the podium box inside the padding).
  const cx = width / 2
  const cy = PAD_TOP + (height - PAD_TOP - PAD_BOTTOM) * 0.55
  const innerW = Math.max(1, width - PAD_X * 2)
  const innerH = Math.max(1, height - PAD_TOP - PAD_BOTTOM)
  s.x = PAD_X + Math.random() * innerW
  s.y = PAD_TOP + innerH * (0.1 + Math.random() * 0.8)

  // Fly away from the centre, squashed vertically so the burst reads as a
  // wide fan, with jitter and a slight upward lift (heat rises).
  let ox = (s.x - cx) / (innerW / 2)
  let oy = (s.y - cy) / (innerH / 2)
  if (Math.hypot(ox, oy) < 0.15) {
    const a = Math.random() * Math.PI * 2
    ox = Math.cos(a)
    oy = Math.sin(a)
  }
  const angle = Math.atan2(oy, ox) + (Math.random() * 2 - 1) * 0.35
  let dx = Math.cos(angle)
  let dy = Math.sin(angle) - 0.35
  const len = Math.hypot(dx, dy)
  dx /= len
  dy /= len
  s.dx = dx
  s.dy = dy

  const z = s.depth
  if (s.kind === 'cinder') {
    s.speed = 25 + Math.random() * 45
    s.size = 2.5 + Math.random() * 4
    s.maxLife = 5 + Math.random() * 5
  } else if (s.kind === 'dot') {
    s.speed = 40 + 140 * z + Math.random() * 30
    s.size = 0.6 + 1.5 * z
    s.maxLife = 2.5 + Math.random() * 3.5
  } else {
    s.speed = 90 + 260 * z * z + Math.random() * 50
    s.size = 0.5 + 1.8 * z
    s.maxLife = 1.8 + Math.random() * 2.5
  }

  if (initial) {
    // Pre-age the field so the first frame is already mid-burst.
    s.life = Math.random() * s.maxLife
    const travelled = s.speed * s.life
    s.x += s.dx * travelled
    s.y += s.dy * travelled
  } else {
    s.life = 0
  }
}

function sparkCount() {
  return Math.round(Math.min(260, Math.max(90, (width * height) / 6500)))
}

function resize() {
  const el = canvas.value
  if (!el) return
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5) // soft glows: full retina resolution would not show
  width = el.clientWidth
  height = el.clientHeight
  el.width = Math.round(width * dpr)
  el.height = Math.round(height * dpr)
  ctx = el.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)

  const target = sparkCount()
  sparks = []
  for (let i = 0; i < target; i++) {
    const s = {} as Spark
    resetSpark(s, true)
    sparks.push(s)
  }

  if (reducedMotion) draw(0)
}

// The fire breathes: bursts of more speed and brightness.
function surge(t: number) {
  return 1 + 0.22 * Math.sin(t * 0.7) + 0.12 * Math.sin(t * 2.1 + 0.8)
}

function draw(dt: number) {
  if (!ctx) return
  const t = elapsed
  const g = surge(t) * SPEED_SCALE

  ctx.clearRect(0, 0, width, height)
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'

  for (const s of sparks) {
    s.life += dt
    const wobbleAmp = s.kind === 'streak' ? 0.1 : s.kind === 'dot' ? 0.35 : 0.3
    const wobble = Math.sin(t * s.wobbleFreq + s.phase) * wobbleAmp
    const vx = (s.dx - s.dy * wobble) * s.speed * g
    // Cinders float: a little extra lift over their life.
    const lift = s.kind === 'cinder' ? -18 * (s.life / s.maxLife) : 0
    const vy = (s.dy + s.dx * wobble) * s.speed * g + lift
    s.x += vx * dt
    s.y += vy * dt

    if (s.life > s.maxLife || s.x < -60 || s.x > width + 60 || s.y < -60 || s.y > height + 60) {
      resetSpark(s, false)
      continue
    }

    const p = s.life / s.maxLife
    const envelope = Math.min(1, p * 6) * (1 - p * p)
    const flicker = 0.7 + 0.3 * Math.sin(t * s.flickerFreq + s.phase)

    if (s.kind === 'cinder') {
      const size = s.size * 6 * (0.85 + 0.15 * flicker)
      ctx.globalAlpha = 0.5 * envelope * flicker
      ctx.drawImage(sprites[s.color], s.x - size / 2, s.y - size / 2, size, size)
      continue
    }

    if (s.kind === 'dot') {
      const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.flickerFreq + s.phase))
      const size = s.size * 5 * (0.8 + 0.2 * twinkle)
      ctx.globalAlpha = (0.35 + 0.65 * s.depth) * envelope * twinkle
      ctx.drawImage(sprites[s.color], s.x - size / 2, s.y - size / 2, size, size)
      continue
    }

    const alpha = (0.3 + 0.7 * s.depth) * envelope * flicker
    if (alpha < 0.02) continue

    const [r, gr, b] = COLORS[s.color]
    const trail = 0.05 + 0.05 * s.depth
    const tx = s.x - vx * trail
    const ty = s.y - vy * trail

    const grad = ctx.createLinearGradient(tx, ty, s.x, s.y)
    grad.addColorStop(0, `rgba(${r}, ${gr}, ${b}, 0)`)
    grad.addColorStop(0.7, `rgba(${r}, ${gr}, ${b}, 0.7)`)
    grad.addColorStop(1, 'rgba(255, 244, 224, 1)')
    ctx.strokeStyle = grad

    ctx.globalAlpha = alpha * 0.22
    ctx.lineWidth = s.size * 4.5
    ctx.beginPath()
    ctx.moveTo(tx, ty)
    ctx.lineTo(s.x, s.y)
    ctx.stroke()

    ctx.globalAlpha = alpha
    ctx.lineWidth = s.size
    ctx.stroke()
  }

  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

function frame(now: number) {
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0
  lastTime = now
  elapsed += dt
  draw(dt)
  rafId = requestAnimationFrame(frame)
}

function start() {
  if (reducedMotion || rafId) return
  lastTime = 0
  rafId = requestAnimationFrame(frame)
}

function stop() {
  cancelAnimationFrame(rafId)
  rafId = 0
}

onMounted(() => {
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  sprites = COLORS.map(makeSprite)
  resize()

  resizeObserver = new ResizeObserver(() => resize())
  if (canvas.value) resizeObserver.observe(canvas.value)

  // Only burn while the podium is on screen.
  intersectionObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) start()
    else stop()
  })
  if (root.value) intersectionObserver.observe(root.value)

  if (visible) start()
})

onBeforeUnmount(() => {
  stop()
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  sparks = []
  ctx = null
})
</script>

<style lang="scss" scoped>
.podium-embers {
  position: absolute;
  // Keep in sync with PAD_X / PAD_TOP / PAD_BOTTOM in the script.
  inset: -170px -260px -120px;
  z-index: 0;
  pointer-events: none;
  // Fade every edge so neither the glow nor the sparks end on a hard line.
  mask-image: radial-gradient(closest-side, #000 60%, transparent 100%);
  -webkit-mask-image: radial-gradient(closest-side, #000 60%, transparent 100%);

  &__canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  // Red light bleeding out from behind the cards, hottest under the leader.
  &__glow {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(22% 30% at 50% 55%, rgba(#f48034, 0.28), transparent 75%),
      radial-gradient(38% 42% at 50% 56%, rgba(#c8402f, 0.38), transparent 75%),
      radial-gradient(52% 50% at 50% 58%, rgba(#8a1e17, 0.3), transparent 80%);
    animation: podium-glow 3.2s ease-in-out infinite alternate;
  }
}

@keyframes podium-glow {
  0% { opacity: 0.7; transform: scale(0.97); }
  40% { opacity: 1; transform: scale(1.02); }
  70% { opacity: 0.82; transform: scale(0.99); }
  100% { opacity: 0.95; transform: scale(1.01); }
}

@media (prefers-reduced-motion: reduce) {
  .podium-embers__glow {
    animation: none;
  }
}
</style>
