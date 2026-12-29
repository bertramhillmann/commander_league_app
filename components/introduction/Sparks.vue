<template>
  <canvas ref="canvas" class="sparks" aria-hidden="true" />
</template>

<script setup lang="ts">
// A burst of sparks streaking across the screen when the introduction changes chapter:
// thin gilt streaks like the ones drifting over the first chapter, and a few embers.
// The canvas draws only while sparks are in flight.

type Spark = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  /** Streak length in seconds of travel; 0 for a round ember. */
  tail: number
  width: number
  color: [number, number, number]
}

const COLORS: Array<[number, number, number]> = [
  [255, 226, 160],
  [243, 205, 138],
  [244, 128, 52],
  [200, 64, 47],
]

const canvas = ref<HTMLCanvasElement | null>(null)
let context: CanvasRenderingContext2D | null = null
let sparks: Spark[] = []
let frame = 0
let last = 0
let width = 0
let height = 0
let calm = false

function fit() {
  const element = canvas.value
  if (!element) return
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  width = element.clientWidth
  height = element.clientHeight
  element.width = Math.round(width * ratio)
  element.height = Math.round(height * ratio)
  context = element.getContext('2d')
  context?.setTransform(ratio, 0, 0, ratio, 0, 0)
}

/** direction 1: the next chapter comes in from the right, so the sparks fly left. */
function burst(direction: number) {
  if (calm || !direction || !canvas.value) return
  if (canvas.value.clientWidth !== width || canvas.value.clientHeight !== height) fit()
  const wide = width >= 1024
  const count = wide ? 90 : 40
  for (let index = 0; index < count; index++) {
    const ember = Math.random() < 0.3
    const speed = (ember ? 260 : 900) + Math.random() * (ember ? 380 : 1300)
    // Mostly across, rising a little, as the streaks on the first chapter.
    const angle = (Math.random() * 0.5 - 0.1) * (direction > 0 ? 1 : -1)
    sparks.push({
      // From the edge the new chapter comes in by, spread over the whole height.
      x: direction > 0 ? width * (0.55 + Math.random() * 0.55) : width * (0.45 - Math.random() * 0.55),
      y: height * (0.1 + Math.random() * 0.85),
      vx: -direction * speed * Math.cos(angle),
      vy: -Math.abs(speed * Math.sin(angle)) - Math.random() * 60,
      life: -Math.random() * 0.18,
      maxLife: 0.45 + Math.random() * (ember ? 0.9 : 0.5),
      tail: ember ? 0 : 0.03 + Math.random() * 0.05,
      width: ember ? 1.5 + Math.random() * 2.5 : 0.8 + Math.random() * 1.4,
      color: COLORS[Math.floor(Math.random() * COLORS.length)]!,
    })
  }
  if (!frame) {
    last = 0
    frame = requestAnimationFrame(draw)
  }
}

function draw(now: number) {
  const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016
  last = now
  if (!context) return
  context.clearRect(0, 0, width, height)
  context.globalCompositeOperation = 'lighter'
  sparks = sparks.filter(spark => spark.life < spark.maxLife)
  for (const spark of sparks) {
    spark.life += dt
    if (spark.life < 0) continue
    spark.x += spark.vx * dt
    spark.y += spark.vy * dt
    // Air brakes them; embers drift up on the heat.
    spark.vx *= 1 - 1.6 * dt
    spark.vy = spark.vy * (1 - 1.2 * dt) - (spark.tail ? 0 : 40 * dt)
    const fade = Math.min(1, spark.life * 10) * (1 - spark.life / spark.maxLife)
    const [r, g, b] = spark.color
    if (spark.tail) {
      const tailX = spark.x - spark.vx * spark.tail
      const tailY = spark.y - spark.vy * spark.tail
      const gradient = context.createLinearGradient(tailX, tailY, spark.x, spark.y)
      gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`)
      gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${fade})`)
      context.strokeStyle = gradient
      context.lineWidth = spark.width
      context.lineCap = 'round'
      context.beginPath()
      context.moveTo(tailX, tailY)
      context.lineTo(spark.x, spark.y)
      context.stroke()
    } else {
      const glow = context.createRadialGradient(spark.x, spark.y, 0, spark.x, spark.y, spark.width * 3)
      glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${fade})`)
      glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
      context.fillStyle = glow
      context.fillRect(spark.x - spark.width * 3, spark.y - spark.width * 3, spark.width * 6, spark.width * 6)
    }
  }
  context.globalCompositeOperation = 'source-over'
  frame = sparks.length ? requestAnimationFrame(draw) : 0
  if (!frame) context.clearRect(0, 0, width, height)
}

onMounted(() => {
  calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  fit()
})
onBeforeUnmount(() => cancelAnimationFrame(frame))

defineExpose({ burst })
</script>

<style lang="scss" scoped>
.sparks {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
