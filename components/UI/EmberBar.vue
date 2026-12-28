<template>
  <div
    ref="root"
    class="ember-bar"
    :class="`ember-bar--${tone}`"
    role="progressbar"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="Math.floor(share * 100)"
    :aria-label="label"
  >
    <div class="ember-bar__trough">
      <div ref="fill" class="ember-bar__fill" :style="{ width: `${shown * 100}%` }">
        <span class="ember-bar__lava" />
        <span v-if="share < 1" class="ember-bar__tip" />
      </div>
    </div>
    <canvas ref="canvas" class="ember-bar__canvas" aria-hidden="true" />
    <slot />
  </div>
</template>

<script setup lang="ts">
// A trough filling up with fire: the fill burns from blood to flame, hottest at
// its tip, and throws cinders that climb off it and drift away with the heat.
// tone: the colour of the fire, red ember or violet arcane.
type Tone = 'ember' | 'arcane'

const props = withDefaults(defineProps<{ value: number, label: string, tone?: Tone }>(), { tone: 'ember' })

type Cinder = {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: number
  life: number
  maxLife: number
  phase: number
  swayFreq: number
  swayAmp: number
  flickerFreq: number
}

const share = computed(() => (Number.isFinite(props.value) ? Math.min(1, Math.max(0, props.value)) : 0))
// Starts empty and fills up once on the page (see the width transition).
const lit = ref(false)
const shown = computed(() => (lit.value ? share.value : 0))

const root = ref<HTMLElement | null>(null)
const fill = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)

// Cinder colours from hottest to coolest; the CSS below holds the matching fire.
const COLORS: Record<Tone, [number, number, number][]> = {
  // Yellow-hot → orange flame → ember → blood.
  ember: [
    [255, 206, 124],
    [244, 128, 52],
    [224, 74, 40],
    [178, 36, 28],
  ],
  // Pale lilac → violet flame → amethyst → indigo.
  arcane: [
    [216, 194, 255],
    [164, 116, 250],
    [122, 72, 226],
    [78, 42, 168],
  ],
}
// How far the canvas reaches past the trough; must match the CSS inset.
const PAD_X = 24
const PAD_TOP = 64
const PAD_BOTTOM = 14

let ctx: CanvasRenderingContext2D | null = null
let sprites: HTMLCanvasElement[] = []
let cinders: Cinder[] = []
let width = 0
let height = 0
let rafId = 0
let lastTime = 0
let elapsed = 0
let spawnDebt = 0
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null

function makeSprite([r, g, b]: [number, number, number]) {
  const size = 32
  const c = document.createElement('canvas')
  c.width = c.height = size
  const context = c.getContext('2d')!
  const glow = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  glow.addColorStop(0, `rgba(${Math.min(255, r + 40)}, ${Math.min(255, g + 70)}, ${Math.min(255, b + 50)}, 1)`)
  glow.addColorStop(0.22, `rgba(${r}, ${g}, ${b}, 0.85)`)
  glow.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.2)`)
  glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
  context.fillStyle = glow
  context.fillRect(0, 0, size, size)
  return c
}

function spawn(fillWidth: number) {
  // Half of them burst from the tip, the others rise off the whole fire.
  const atTip = Math.random() < 0.5
  const reach = Math.min(fillWidth, 46)
  const hot = Math.random()
  const big = Math.random() < 0.16
  cinders.push({
    x: PAD_X + (atTip ? fillWidth - Math.random() * reach : Math.random() * fillWidth),
    y: PAD_TOP + Math.random() * Math.max(2, height - PAD_TOP - PAD_BOTTOM) * 0.7,
    vx: (atTip ? 6 : 2) + Math.random() * (atTip ? 22 : 9),
    vy: 14 + Math.random() * (atTip ? 44 : 28),
    size: big ? 2.4 + Math.random() * 1.8 : 0.8 + Math.random() * 1.3,
    color: hot < 0.14 ? 0 : hot < 0.5 ? 1 : hot < 0.82 ? 2 : 3,
    life: 0,
    maxLife: 0.9 + Math.random() * 1.5,
    phase: Math.random() * Math.PI * 2,
    swayFreq: 2.5 + Math.random() * 4,
    swayAmp: 5 + Math.random() * 12,
    flickerFreq: 5 + Math.random() * 9,
  })
}

function resize() {
  const el = canvas.value
  if (!el) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  width = el.clientWidth
  height = el.clientHeight
  el.width = Math.round(width * dpr)
  el.height = Math.round(height * dpr)
  ctx = el.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
}

function frame(now: number) {
  rafId = requestAnimationFrame(frame)
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0
  lastTime = now
  elapsed += dt
  if (!ctx) return

  // The fill's own width, so the cinders follow the tip while it is still growing.
  const fillWidth = fill.value?.offsetWidth ?? 0
  if (fillWidth > 1) {
    spawnDebt += Math.min(60, 14 + fillWidth / 18) * dt
    while (spawnDebt >= 1) {
      spawnDebt--
      spawn(fillWidth)
    }
  }

  ctx.clearRect(0, 0, width, height)
  ctx.globalCompositeOperation = 'lighter'
  cinders = cinders.filter((cinder) => (cinder.life += dt) < cinder.maxLife)
  for (const cinder of cinders) {
    const age = cinder.life / cinder.maxLife
    cinder.x += (cinder.vx + Math.cos(elapsed * cinder.swayFreq + cinder.phase) * cinder.swayAmp) * dt
    cinder.y -= cinder.vy * dt
    // Cinders cool as they climb: smaller, darker, gone.
    const size = cinder.size * 6 * (1 - 0.5 * age)
    ctx.globalAlpha = Math.min(1, age * 8) * (1 - age * age) * (0.7 + 0.3 * Math.sin(elapsed * cinder.flickerFreq + cinder.phase))
    const sprite = sprites[Math.min(sprites.length - 1, cinder.color + (age > 0.6 ? 1 : 0))]!
    ctx.drawImage(sprite, cinder.x - size / 2, cinder.y - size / 2, size, size)
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

function stop() {
  cancelAnimationFrame(rafId)
  rafId = 0
}

onMounted(() => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!reducedMotion) {
    sprites = COLORS[props.tone].map(makeSprite)
    resize()
    resizeObserver = new ResizeObserver(resize)
    if (canvas.value) resizeObserver.observe(canvas.value)
  }
  // Fills up when it first comes into view, and burns only while it is on screen.
  intersectionObserver = new IntersectionObserver((entries) => {
    const visible = entries.at(-1)!.isIntersecting
    if (visible) lit.value = true
    if (reducedMotion) return
    if (visible && !rafId) {
      lastTime = 0
      rafId = requestAnimationFrame(frame)
    } else if (!visible) {
      stop()
    }
  })
  if (root.value) intersectionObserver.observe(root.value)
})

onBeforeUnmount(() => {
  stop()
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  cinders = []
  ctx = null
})
</script>

<style lang="scss" scoped>
.ember-bar {
  --bar-height: 16px;

  // The fire's colours; those without a theme variable are bare "r, g, b".
  &--ember {
    --fire-trough: linear-gradient(180deg, #020202, #120807 70%, #1b0b09);
    --fire-fill: linear-gradient(90deg, #3d0909, #{$color-primary-dark} 18%, #{$color-primary} 62%, #{$color-primary-light});
    --fire-glow: #{rgba($color-primary-light, 0.5)};
    --fire-tip-glow: #{rgba($color-primary-light, 0.6)};
    --fire-halo: #{rgba($color-primary, 0.45)};
    --fire-edge: 255, 214, 160;
    --fire-seam-hot: 255, 190, 100;
    --fire-seam: 244, 128, 52;
    --fire-seam-deep: 224, 74, 40;
    --fire-tip-core: 255, 236, 200;
    --fire-tip: 255, 170, 84;
  }

  &--arcane {
    --fire-trough: linear-gradient(180deg, #020202, #0b0814 70%, #120c20);
    --fire-fill: linear-gradient(90deg, #1d0d42, #{$color-arcane-dark} 18%, #{$color-arcane} 62%, #{$color-arcane-light});
    --fire-glow: #{rgba($color-arcane-light, 0.5)};
    --fire-tip-glow: #{rgba($color-arcane-light, 0.6)};
    --fire-halo: #{rgba($color-arcane, 0.45)};
    --fire-edge: 222, 206, 255;
    --fire-seam-hot: 206, 176, 255;
    --fire-seam: 164, 116, 250;
    --fire-seam-deep: 122, 72, 226;
    --fire-tip-core: 244, 236, 255;
    --fire-tip: 190, 150, 255;
  }

  position: relative;
  isolation: isolate;
  height: var(--bar-height);

  &__trough {
    position: absolute;
    inset: 0;
    border: 1px solid rgba($color-accent-dark, 0.75);
    background: var(--fire-trough);
    box-shadow:
      inset 0 2px 5px rgba(0, 0, 0, 0.95),
      0 0 0 3px rgba(5, 4, 4, 0.85),
      0 0 0 4px rgba($color-accent, 0.12);
  }

  &__fill {
    position: relative;
    height: 100%;
    background: var(--fire-fill);
    box-shadow:
      0 0 12px var(--fire-glow),
      0 0 34px var(--fire-halo);
    transition: width 1.8s cubic-bezier(0.16, 0.84, 0.3, 1);
  }

  // Glowing seams drifting through the fire, with a lighter upper edge.
  &__lava {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background:
      linear-gradient(180deg, rgba(var(--fire-edge), 0.3), transparent 32%, transparent 70%, rgba(0, 0, 0, 0.4)),
      radial-gradient(26px 8px at 30px 60%, rgba(var(--fire-seam), 0.75), transparent 75%) 0 0 / 130px 100%,
      radial-gradient(40px 7px at 80px 35%, rgba(var(--fire-seam-deep), 0.85), transparent 75%) 0 0 / 190px 100%,
      radial-gradient(16px 6px at 50px 75%, rgba(var(--fire-seam-hot), 0.55), transparent 75%) 0 0 / 110px 100%;
    animation:
      ember-bar-flow 7s linear infinite,
      ember-bar-flicker 2.3s ease-in-out infinite alternate;
  }

  // The burning head.
  &__tip {
    position: absolute;
    top: 50%;
    right: -13px;
    width: 46px;
    height: calc(var(--bar-height) * 2.6);
    transform: translateY(-50%);
    background:
      radial-gradient(9% 26% at 68% 50%, rgba(var(--fire-tip-core), 0.95), transparent 100%),
      radial-gradient(34% 34% at 66% 50%, rgba(var(--fire-tip), 0.8), transparent 100%),
      radial-gradient(50% 50% at 60% 50%, var(--fire-tip-glow), transparent 100%);
    mix-blend-mode: screen;
    animation: ember-bar-flicker 0.9s ease-in-out infinite alternate;
  }

  &__canvas {
    position: absolute;
    // Keep in sync with PAD_X / PAD_TOP / PAD_BOTTOM in the script.
    top: -64px;
    left: -24px;
    z-index: 1;
    width: calc(100% + 48px);
    height: calc(100% + 78px);
    pointer-events: none;
  }
}

@keyframes ember-bar-flow {
  to { background-position: 0 0, 130px 0, 190px 0, 220px 0; }
}

@keyframes ember-bar-flicker {
  0% { opacity: 0.7; }
  35% { opacity: 1; }
  60% { opacity: 0.8; }
  100% { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .ember-bar__fill {
    transition: none;
  }

  .ember-bar__lava,
  .ember-bar__tip {
    animation: none;
  }
}
</style>
