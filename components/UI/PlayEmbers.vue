<template>
  <span class="play-embers" aria-hidden="true">
    <span v-if="!gold" class="play-embers__heat" />
    <canvas ref="canvas" class="play-embers__canvas" />
  </span>
</template>

<script setup lang="ts">
// A handful of embers dancing up through a small button: the FirestormBackground
// look in miniature. Fills its positioned parent; additive blending on one canvas.
// speed scales how fast and far the embers climb (taller hosts want more), max caps their count.
// gold: treasure sparks instead of fire, and no coals (an unlock's missive).
const props = withDefaults(defineProps<{ speed?: number, max?: number, gold?: boolean }>(), { speed: 1, max: 18, gold: false })

type Ember = {
  x: number
  y: number
  vy: number // rise speed, px/s
  drift: number // steady sideways lean, px/s
  size: number
  color: number
  life: number
  maxLife: number
  phase: number
  swayFreq: number
  swayAmp: number
  flickerFreq: number
}

const canvas = ref<HTMLCanvasElement | null>(null)

// Yellow-hot → orange flame → ember → blood: a fire, not glitter.
const COLORS: [number, number, number][] = [
  [255, 196, 110],
  [244, 128, 52],
  [220, 80, 40],
  [180, 40, 30],
]
const COLOR_WEIGHTS = [0.1, 0.35, 0.35, 0.2]
// Pale gold → gold → old gold → bronze, for the gold sparks.
const GOLD: [number, number, number][] = [
  [255, 236, 170],
  [232, 196, 110],
  [201, 162, 74],
  [150, 108, 46],
]

let ctx: CanvasRenderingContext2D | null = null
let embers: Ember[] = []
let sprites: HTMLCanvasElement[] = []
let width = 0
let height = 0
let rafId = 0
let lastTime = 0
let elapsed = 0
let observer: ResizeObserver | null = null
// Nothing is drawn while the canvas is out of view.
let visibility: IntersectionObserver | null = null
// The window the canvas lives in: it may sit in another tab (the ready check),
// whose frames keep coming while the app's own tab is in the background.
let view: Window & typeof globalThis = window

function pickColor() {
  let r = Math.random()
  for (let i = 0; i < COLOR_WEIGHTS.length; i++) {
    r -= COLOR_WEIGHTS[i]
    if (r <= 0) return i
  }
  return COLOR_WEIGHTS.length - 1
}

function makeSprite([r, g, b]: [number, number, number]) {
  const size = 32
  const c = view.document.createElement('canvas')
  c.width = c.height = size
  const g2 = c.getContext('2d')!
  const grad = g2.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  // No white core: embers glow through, they do not glint.
  grad.addColorStop(0, `rgba(${Math.min(255, r + 30)}, ${Math.min(255, g + 50)}, ${b + 30}, 1)`)
  grad.addColorStop(0.25, `rgba(${r}, ${g}, ${b}, 0.8)`)
  grad.addColorStop(0.6, `rgba(${r}, ${g}, ${b}, 0.2)`)
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
  g2.fillStyle = grad
  g2.fillRect(0, 0, size, size)
  return c
}

function resetEmber(e: Ember, initial: boolean) {
  e.color = pickColor()
  e.x = Math.random() * width
  e.y = initial ? Math.random() * height : height + 2 + Math.random() * 4
  e.vy = (10 + Math.random() * 22) * props.speed // carried up on the heat
  e.drift = (1 + Math.random() * 5) * Math.sqrt(props.speed) // leans up-right, like the storm
  e.size = 0.9 + Math.random() * 1.5
  e.maxLife = 1 + Math.random() * 1.8
  e.life = initial ? Math.random() * e.maxLife : 0
  e.phase = Math.random() * Math.PI * 2
  e.swayFreq = 3 + Math.random() * 5
  e.swayAmp = (4 + Math.random() * 7) * Math.sqrt(props.speed)
  e.flickerFreq = 2 + Math.random() * 4
}

function resize() {
  const el = canvas.value
  if (!el) return
  const dpr = Math.min(view.devicePixelRatio || 1, 2)
  width = el.clientWidth
  height = el.clientHeight
  el.width = Math.round(width * dpr)
  el.height = Math.round(height * dpr)
  ctx = el.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)

  const target = Math.round(Math.min(props.max, Math.max(6, width / 8)))
  while (embers.length < target) {
    const e = {} as Ember
    resetEmber(e, true)
    embers.push(e)
  }
  embers.length = target
}

function draw(dt: number) {
  if (!ctx) return
  const t = elapsed
  ctx.clearRect(0, 0, width, height)
  ctx.globalCompositeOperation = 'lighter'

  for (const e of embers) {
    e.life += dt
    e.y -= e.vy * dt
    // The sway's derivative, so the ember dances side to side as it rises.
    e.x += (e.drift + Math.cos(t * e.swayFreq + e.phase) * e.swayAmp) * dt

    if (e.life > e.maxLife || e.y < -4 || e.x > width + 4) {
      resetEmber(e, false)
      continue
    }

    const p = e.life / e.maxLife
    const envelope = Math.min(1, p * 6) * (1 - p * p)
    // A slow, shallow pulse rather than a twinkle.
    const glow = 0.75 + 0.25 * Math.sin(t * e.flickerFreq + e.phase)
    // Embers cool as they climb: shrink and darken toward the top.
    const cool = 1 - 0.5 * p
    const size = e.size * 5 * cool
    ctx.globalAlpha = envelope * glow * 0.85
    // Yellow-hot embers redden as they age.
    const color = Math.min(sprites.length - 1, e.color + (p > 0.6 ? 1 : 0))
    ctx.drawImage(sprites[color], e.x - size / 2, e.y - size / 2, size, size)
  }

  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

function frame(now: number) {
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0
  lastTime = now
  elapsed += dt
  draw(dt)
  rafId = view.requestAnimationFrame(frame)
}

onMounted(() => {
  view = (canvas.value?.ownerDocument.defaultView ?? window) as Window & typeof globalThis
  if (view.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  sprites = (props.gold ? GOLD : COLORS).map(makeSprite)
  resize()
  observer = new view.ResizeObserver(resize)
  visibility = new view.IntersectionObserver((entries) => {
    view.cancelAnimationFrame(rafId)
    lastTime = 0
    if (entries.at(-1)?.isIntersecting) rafId = view.requestAnimationFrame(frame)
  })
  if (canvas.value) {
    observer.observe(canvas.value)
    visibility.observe(canvas.value)
  }
})

onBeforeUnmount(() => {
  view.cancelAnimationFrame(rafId)
  observer?.disconnect()
  visibility?.disconnect()
  embers = []
  ctx = null
})
</script>

<style lang="scss" scoped>
.play-embers {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;

  &__canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  // Coals glowing along the bottom edge, flaring unevenly.
  &__heat {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(60% 80% at 25% 125%, rgba(#f48034, 0.45), transparent 70%),
      radial-gradient(55% 75% at 75% 130%, rgba($color-primary-light, 0.5), transparent 70%),
      linear-gradient(0deg, rgba($color-primary, 0.35), transparent 70%);
    animation: play-heat 1.7s steps(1, end) infinite, play-heat-ease 3.1s ease-in-out infinite alternate;

    // Flame tongues: soft red blobs licking up from the coals and burning out.
    &::before,
    &::after {
      content: '';
      position: absolute;
      left: -10%;
      right: -10%;
      bottom: -60%;
      height: 120%;
      filter: blur(3px);
      mix-blend-mode: screen;
      will-change: transform, opacity;
    }

    &::before {
      background:
        radial-gradient(12% 45% at 18% 70%, rgba(#f48034, 0.55), transparent 70%),
        radial-gradient(10% 40% at 52% 75%, rgba($color-primary-light, 0.6), transparent 70%),
        radial-gradient(11% 42% at 84% 72%, rgba(#f48034, 0.45), transparent 70%);
      animation: play-flame 1.3s ease-out infinite;
    }

    &::after {
      background:
        radial-gradient(10% 40% at 34% 72%, rgba($color-primary-light, 0.55), transparent 70%),
        radial-gradient(12% 45% at 68% 70%, rgba(#f48034, 0.5), transparent 70%);
      animation: play-flame 1.3s ease-out -0.65s infinite;
    }
  }
}

// Irregular flicker, stepped so it jumps like real fire.
@keyframes play-heat {
  0% { opacity: 0.8; }
  12% { opacity: 1; }
  27% { opacity: 0.7; }
  41% { opacity: 0.95; }
  58% { opacity: 0.75; }
  73% { opacity: 1; }
  88% { opacity: 0.85; }
}

@keyframes play-heat-ease {
  from { filter: brightness(0.85); }
  to { filter: brightness(1.2); }
}

@keyframes play-flame {
  0% { transform: translateY(0) scaleY(0.7); opacity: 0; }
  20% { opacity: 1; }
  100% { transform: translateY(-45%) scaleY(1.2); opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .play-embers__heat,
  .play-embers__heat::before,
  .play-embers__heat::after {
    animation: none;
  }
}
</style>
