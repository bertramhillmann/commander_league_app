<template>
  <div class="firestorm" aria-hidden="true">
    <div class="firestorm__heat" />
    <div class="firestorm__streaks" />
    <canvas ref="canvas" class="firestorm__canvas" />
    <div class="firestorm__vignette" />
  </div>
</template>

<script setup lang="ts">
// Diagonal firestorm: streaking embers blown from the bottom-left toward the
// top-right in gusts, twinkling point sparks drifting among them, and a few
// large slow cinders. Drawn on one canvas with additive blending; CSS layers
// underneath supply the heat glow and smoke.

// streak: fast tracer with a tail · dot: small twinkling point · cinder: big soft glow
type SparkKind = 'streak' | 'dot' | 'cinder'

type Spark = {
  x: number
  y: number
  dx: number // unit travel direction
  dy: number
  speed: number
  size: number
  depth: number // 0 = far, 1 = near
  color: number
  life: number
  maxLife: number
  phase: number
  wobbleFreq: number
  flickerFreq: number
  kind: SparkKind
}

const canvas = ref<HTMLCanvasElement | null>(null)

// White-hot → polished gilt → gilt → flame → ember (theme palette + hot tones).
const COLORS: [number, number, number][] = [
  [255, 246, 220],
  [243, 205, 138],
  [227, 173, 92],
  [244, 128, 52],
  [200, 64, 47],
]
// Weighted toward the warm golds, with some white-hot and red.
const COLOR_WEIGHTS = [0.12, 0.24, 0.26, 0.22, 0.16]

// ~34° above horizontal, travelling up and to the right.
const BASE_ANGLE = (-34 * Math.PI) / 180
const ANGLE_JITTER = (9 * Math.PI) / 180

let ctx: CanvasRenderingContext2D | null = null
// The window the canvas lives in. Usually this one, but the ready check is
// teleported into its own tab, whose frames and resizes are its own.
let view: Window | null = null
let sparks: Spark[] = []
let sprites: HTMLCanvasElement[] = []
let width = 0
let height = 0
let rafId = 0
let lastTime = 0
let elapsed = 0
let reducedMotion = false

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
  const c = (canvas.value?.ownerDocument ?? document).createElement('canvas')
  c.width = c.height = size
  const g2 = c.getContext('2d')!
  const grad = g2.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, `rgba(255, 250, 235, 1)`)
  grad.addColorStop(0.18, `rgba(${r}, ${g}, ${b}, 0.9)`)
  grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.25)`)
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
  g2.fillStyle = grad
  g2.fillRect(0, 0, size, size)
  return c
}

function pickKind(): SparkKind {
  const r = Math.random()
  if (r < 0.25) return 'cinder'
  if (r < 0.8) return 'dot'
  return 'streak'
}

function resetSpark(s: Spark, initial: boolean) {
  s.kind = pickKind()
  // Dots scatter over a wider fan so they cut across the streaks.
  const jitter = s.kind === 'dot' ? ANGLE_JITTER * 2.2 : ANGLE_JITTER
  const angle = BASE_ANGLE + (Math.random() * 2 - 1) * jitter
  s.dx = Math.cos(angle)
  s.dy = Math.sin(angle)
  s.depth = Math.random()
  s.color = pickColor()
  s.phase = Math.random() * Math.PI * 2
  s.wobbleFreq = 1.5 + Math.random() * 3
  s.flickerFreq = 8 + Math.random() * 18

  const z = s.depth
  if (s.kind === 'cinder') {
    s.speed = 35 + Math.random() * 65
    s.size = 3 + Math.random() * 5
    s.maxLife = 9 + Math.random() * 8
  } else if (s.kind === 'dot') {
    s.speed = 40 + 220 * z + Math.random() * 40
    s.size = 0.6 + 1.6 * z
    s.maxLife = 3 + Math.random() * 5
    s.wobbleFreq = 2 + Math.random() * 4
    s.flickerFreq = 3 + Math.random() * 9
  } else {
    s.speed = 100 + 400 * z * z + Math.random() * 60
    s.size = 0.5 + 2.1 * z
    s.maxLife = 3 + Math.random() * 5
  }
  s.life = initial ? Math.random() * s.maxLife : 0

  const margin = 80
  if (initial) {
    s.x = Math.random() * width
    s.y = Math.random() * height
    return
  }
  // Enter from the left or bottom edge, weighted by how much flow crosses each.
  const leftWeight = height * Math.abs(s.dx)
  const bottomWeight = width * Math.abs(s.dy)
  if (Math.random() * (leftWeight + bottomWeight) < leftWeight) {
    s.x = -margin * Math.random()
    s.y = Math.random() * (height + margin)
  } else {
    s.x = Math.random() * width - margin
    s.y = height + margin * Math.random()
  }
}

function sparkCount() {
  return Math.round(Math.min(560, Math.max(180, (width * height) / 3300)))
}

function resize() {
  const el = canvas.value
  if (!el) return
  const dpr = Math.min(view?.devicePixelRatio || 1, 1.5) // soft glows: full retina resolution would not show
  width = el.clientWidth
  height = el.clientHeight
  el.width = Math.round(width * dpr)
  el.height = Math.round(height * dpr)
  ctx = el.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)

  const target = sparkCount()
  while (sparks.length < target) {
    const s = {} as Spark
    resetSpark(s, true)
    sparks.push(s)
  }
  sparks.length = target

  if (reducedMotion) draw(0)
}

// Gusts: the whole storm breathes faster and slower.
function gust(t: number) {
  return 1 + 0.28 * Math.sin(t * 0.55) + 0.16 * Math.sin(t * 1.7 + 1.3) + 0.08 * Math.sin(t * 4.1)
}

function draw(dt: number) {
  if (!ctx) return
  const t = elapsed
  const g = gust(t)

  ctx.clearRect(0, 0, width, height)
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'

  for (const s of sparks) {
    s.life += dt
    // Sideways flutter perpendicular to the travel direction.
    const wobbleAmp = s.kind === 'streak' ? 0.12 : s.kind === 'dot' ? 0.4 : 0.35
    const wobble = Math.sin(t * s.wobbleFreq + s.phase) * wobbleAmp
    const vx = (s.dx - s.dy * wobble) * s.speed * g
    const vy = (s.dy + s.dx * wobble) * s.speed * g
    s.x += vx * dt
    s.y += vy * dt

    if (s.life > s.maxLife || s.x > width + 120 || s.y < -120) {
      resetSpark(s, false)
      continue
    }

    // Fade in quickly, burn, then gutter out.
    const p = s.life / s.maxLife
    const envelope = Math.min(1, p * 8) * (1 - p * p)
    const flicker = 0.7 + 0.3 * Math.sin(t * s.flickerFreq + s.phase)
    const [r, gr, b] = COLORS[s.color]

    if (s.kind === 'cinder') {
      const size = s.size * 6 * (0.85 + 0.15 * flicker)
      ctx.globalAlpha = 0.55 * envelope * flicker
      ctx.drawImage(sprites[s.color], s.x - size / 2, s.y - size / 2, size, size)
      continue
    }

    if (s.kind === 'dot') {
      // Stronger twinkle than the streaks: points flare and dim.
      const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.flickerFreq + s.phase))
      const size = s.size * 5 * (0.8 + 0.2 * twinkle)
      ctx.globalAlpha = (0.35 + 0.65 * s.depth) * envelope * twinkle
      ctx.drawImage(sprites[s.color], s.x - size / 2, s.y - size / 2, size, size)
      continue
    }

    const alpha = (0.3 + 0.7 * s.depth) * envelope * flicker
    if (alpha < 0.02) continue

    // Streak length grows with speed, so near sparks read as fast tracers.
    const trail = 0.05 + 0.055 * s.depth
    const tx = s.x - vx * trail
    const ty = s.y - vy * trail

    const grad = ctx.createLinearGradient(tx, ty, s.x, s.y)
    grad.addColorStop(0, `rgba(${r}, ${gr}, ${b}, 0)`)
    grad.addColorStop(0.7, `rgba(${r}, ${gr}, ${b}, 0.7)`)
    grad.addColorStop(1, `rgba(255, 248, 228, 1)`)
    ctx.strokeStyle = grad

    // Soft glow pass, then the bright core.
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
  // Clamp dt so returning to a background tab does not teleport sparks.
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0
  lastTime = now
  elapsed += dt
  draw(dt)
  rafId = view?.requestAnimationFrame(frame) ?? 0
}

onMounted(() => {
  view = canvas.value?.ownerDocument.defaultView ?? window
  reducedMotion = view.matchMedia('(prefers-reduced-motion: reduce)').matches
  sprites = COLORS.map(makeSprite)
  resize()
  view.addEventListener('resize', resize)
  if (!reducedMotion) rafId = view.requestAnimationFrame(frame)
})

onBeforeUnmount(() => {
  // The ready tab may already be closed or navigated away by now.
  try {
    view?.cancelAnimationFrame(rafId)
    view?.removeEventListener('resize', resize)
  } catch {}
  view = null
  sparks = []
  ctx = null
})
</script>

<style lang="scss" scoped>
.firestorm {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;

  &__canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  // The source of the storm: a hot corner bottom-left, spill-light top-right.
  &__heat {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(50% 55% at 0% 100%, rgba(#f48034, 0.16), transparent 70%),
      radial-gradient(75% 80% at 10% 95%, rgba($color-primary, 0.26), transparent 75%),
      radial-gradient(55% 50% at 100% 0%, rgba($color-primary-dark, 0.24), transparent 70%),
      linear-gradient(35deg, rgba($color-primary-dark, 0.2), transparent 60%);
    animation: heat-flicker 2.6s ease-in-out infinite alternate;
  }

  // Smoke and heat streaks drifting along the same diagonal as the sparks.
  &__streaks {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 260vmax;
    height: 260vmax;
    transform: translate(-50%, -50%) rotate(-34deg);
    // Kept faint: a hint of smoke, not visible stripes.
    opacity: 0.35;

    &::before,
    &::after {
      content: '';
      position: absolute;
      top: 0;
      bottom: 0;
      left: -1400px;
      right: 0;
      will-change: transform;
    }

    &::before {
      background-image:
        radial-gradient(42% 5% at 30% 40%, rgba($color-primary-light, 0.2), transparent 70%),
        radial-gradient(34% 3.5% at 76% 74%, rgba($color-accent, 0.1), transparent 70%),
        radial-gradient(50% 4.5% at 60% 14%, rgba($color-primary, 0.24), transparent 70%);
      background-size: 900px 420px;
      animation: streak-drift-near 4s linear infinite;
    }

    &::after {
      background-image:
        radial-gradient(48% 7% at 20% 70%, rgba($color-primary, 0.22), transparent 70%),
        radial-gradient(38% 5% at 70% 30%, rgba(#f48034, 0.1), transparent 70%);
      background-size: 1400px 640px;
      animation: streak-drift-far 10s linear infinite;
    }
  }

  // Keeps the heading and card legible over the storm.
  &__vignette {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(40% 48% at 50% 50%, rgba(#050404, 0.7), transparent 100%),
      radial-gradient(130% 110% at 50% 50%, transparent 45%, rgba(0, 0, 0, 0.7) 100%),
      rgba(0, 0, 0, 0.18);
  }
}

@keyframes heat-flicker {
  0% { opacity: 0.75; }
  35% { opacity: 1; }
  55% { opacity: 0.85; }
  100% { opacity: 1; }
}

@keyframes streak-drift-near {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(900px, 0, 0); }
}

@keyframes streak-drift-far {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(1400px, 0, 0); }
}

@media (prefers-reduced-motion: reduce) {
  .firestorm__heat,
  .firestorm__streaks::before,
  .firestorm__streaks::after {
    animation: none;
  }
}
</style>
