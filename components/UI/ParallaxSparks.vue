<template>
  <div class="parallax-sparks" aria-hidden="true">
    <canvas ref="back" class="parallax-sparks__canvas parallax-sparks__canvas--back" />
    <canvas ref="front" class="parallax-sparks__canvas parallax-sparks__canvas--front" />
  </div>
</template>

<script setup lang="ts">
// Sparks drifting up through the page at several depths. When the page scrolls,
// every layer moves by its own share of the scroll: far motes barely move, near
// embers follow more of it, and a few large out-of-focus embers in front of the
// content move faster than the page. The differing speeds read as depth.
// Two fixed canvases fill the screen: one under the content, one over it.

type Layer = {
  /** Share of the page's scroll the layer moves by: < 1 behind the page, > 1 in front. */
  parallax: number
  /** Screen area (px²) per spark. */
  areaPerSpark: number
  size: [number, number]
  alpha: [number, number]
  /** Upward drift in px/s. */
  rise: [number, number]
  /** Indexes into COLORS, from the far (red, dim) to the near (gilt, hot). */
  colors: number[]
  front?: boolean
  /** Out of focus: a soft disc, no hot core. */
  bokeh?: boolean
}

type Spark = {
  layer: Layer
  x: number
  y: number
  size: number
  alpha: number
  rise: number
  color: number
  phase: number
  sway: number
  swayFreq: number
  twinkleFreq: number
}

// White-hot → polished gilt → gilt → flame → ember, as in FirestormBackground.
const COLORS: [number, number, number][] = [
  [255, 246, 220],
  [243, 205, 138],
  [227, 173, 92],
  [244, 128, 52],
  [200, 64, 47],
]

const LAYERS: Layer[] = [
  { parallax: 0.12, areaPerSpark: 7000, size: [0.5, 1.3], alpha: [0.18, 0.4], rise: [4, 10], colors: [3, 4, 4] },
  { parallax: 0.32, areaPerSpark: 17000, size: [1.1, 2.2], alpha: [0.3, 0.6], rise: [10, 20], colors: [2, 3, 4] },
  { parallax: 0.6, areaPerSpark: 48000, size: [2.2, 4], alpha: [0.45, 0.8], rise: [18, 34], colors: [0, 1, 2, 3] },
  { parallax: 1.45, areaPerSpark: 190000, size: [9, 22], alpha: [0.05, 0.13], rise: [26, 46], colors: [1, 2, 3], front: true, bokeh: true },
]

// Sparks wrap round a band this much taller than the screen, so none pop in at the edge.
const MARGIN = 60

const back = ref<HTMLCanvasElement | null>(null)
const front = ref<HTMLCanvasElement | null>(null)

let backCtx: CanvasRenderingContext2D | null = null
let frontCtx: CanvasRenderingContext2D | null = null
let sprites: HTMLCanvasElement[] = []
let bokehSprites: HTMLCanvasElement[] = []
let sparks: Spark[] = []
let width = 0
let height = 0
let rafId = 0
let lastTime = 0
let elapsed = 0
let lastScroll = 0
let scrollVelocity = 0
let reducedMotion = false

const between = ([min, max]: [number, number]) => min + Math.random() * (max - min)
const wrap = (value: number, span: number) => ((value % span) + span) % span

function makeSprite([r, g, b]: [number, number, number], bokeh: boolean) {
  const size = 64
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g2 = c.getContext('2d')!
  const grad = g2.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  if (bokeh) {
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.9)`)
    grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.55)`)
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
  } else {
    grad.addColorStop(0, 'rgba(255, 250, 235, 1)')
    grad.addColorStop(0.18, `rgba(${r}, ${g}, ${b}, 0.9)`)
    grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.25)`)
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
  }
  g2.fillStyle = grad
  g2.fillRect(0, 0, size, size)
  return c
}

function makeSpark(layer: Layer): Spark {
  return {
    layer,
    x: Math.random() * width,
    y: Math.random() * (height + 2 * MARGIN),
    size: between(layer.size),
    alpha: between(layer.alpha),
    rise: between(layer.rise),
    color: layer.colors[Math.floor(Math.random() * layer.colors.length)]!,
    phase: Math.random() * Math.PI * 2,
    sway: 4 + Math.random() * (layer.bokeh ? 30 : 14),
    swayFreq: 0.15 + Math.random() * 0.45,
    twinkleFreq: 0.8 + Math.random() * 2.6,
  }
}

function setupCanvas(el: HTMLCanvasElement, dpr: number) {
  el.width = Math.round(width * dpr)
  el.height = Math.round(height * dpr)
  const ctx = el.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  return ctx
}

function resize() {
  if (!back.value || !front.value) return
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5) // soft glows: full retina resolution would not show
  const oldWidth = width
  width = back.value.clientWidth
  height = back.value.clientHeight
  backCtx = setupCanvas(back.value, dpr)
  frontCtx = setupCanvas(front.value, dpr)

  // Keep the sparks already on screen; add or drop some to match the new area.
  const kept: Spark[] = []
  for (const layer of LAYERS) {
    const target = Math.max(layer.front ? 4 : 12, Math.round((width * height) / layer.areaPerSpark))
    const own = sparks.filter(spark => spark.layer === layer).slice(0, target)
    if (oldWidth && oldWidth !== width) for (const spark of own) spark.x *= width / oldWidth
    while (own.length < target) own.push(makeSpark(layer))
    kept.push(...own)
  }
  sparks = kept

  if (reducedMotion) draw()
}

function draw() {
  if (!backCtx || !frontCtx) return
  const scroll = reducedMotion ? 0 : window.scrollY
  const band = height + 2 * MARGIN

  for (const ctx of [backCtx, frontCtx]) {
    ctx.clearRect(0, 0, width, height)
    ctx.globalCompositeOperation = 'lighter'
  }

  for (const spark of sparks) {
    const { layer } = spark
    const ctx = layer.front ? frontCtx : backCtx
    const y = wrap(spark.y - scroll * layer.parallax, band) - MARGIN
    const x = spark.x + Math.sin(elapsed * spark.swayFreq + spark.phase) * spark.sway
    const twinkle = 0.7 + 0.3 * Math.sin(elapsed * spark.twinkleFreq + spark.phase)

    const size = spark.size * (layer.bokeh ? 4 : 6)
    // A fast scroll smears the near sparks into short streaks along it.
    const smear = Math.min(size * 3, Math.abs(scrollVelocity * layer.parallax) * 0.02 * spark.size)
    ctx.globalAlpha = spark.alpha * twinkle * (smear ? size / (size + smear * 0.6) : 1)
    ctx.drawImage(
      (layer.bokeh ? bokehSprites : sprites)[spark.color]!,
      x - size / 2,
      y - (size + smear) / 2,
      size,
      size + smear,
    )
  }

  for (const ctx of [backCtx, frontCtx]) {
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
}

function frame(now: number) {
  // Clamped so coming back to a background tab does not jump every spark.
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0
  lastTime = now
  elapsed += dt

  const scroll = window.scrollY
  if (dt) {
    // Smoothed px/s, so the smear eases in and out instead of flickering.
    const velocity = (scroll - lastScroll) / dt
    scrollVelocity += (velocity - scrollVelocity) * Math.min(1, dt * 12)
  }
  lastScroll = scroll

  for (const spark of sparks) spark.y -= spark.rise * dt
  draw()
  rafId = requestAnimationFrame(frame)
}

onMounted(() => {
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  sprites = COLORS.map(color => makeSprite(color, false))
  bokehSprites = COLORS.map(color => makeSprite(color, true))
  lastScroll = window.scrollY
  resize()
  window.addEventListener('resize', resize)
  if (!reducedMotion) rafId = requestAnimationFrame(frame)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId)
  window.removeEventListener('resize', resize)
  sparks = []
  backCtx = frontCtx = null
})
</script>

<style lang="scss" scoped>
.parallax-sparks {
  display: contents;
}

.parallax-sparks__canvas {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  // Phones: as tall as the screen gets, so a hiding address bar does not resize it.
  height: 100vh;
  height: 100lvh;
  pointer-events: none;

  // Above body::before's backdrop, below the page content.
  &--back {
    z-index: -1;
  }

  // Over the content, under the top menu (z-index 40).
  &--front {
    z-index: 5;
  }
}
</style>
