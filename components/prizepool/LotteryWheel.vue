<template>
  <figure class="wheel">
    <span class="wheel__pointer" aria-hidden="true" />
    <svg viewBox="-104 -104 208 208" role="img" :aria-label="`Lottery wheel: ${segments.map((segment) => `${segment.name} ${segment.percent}`).join(', ')}`">
      <circle r="101" class="wheel__rim" />
      <g :transform="`rotate(${rotation})`">
        <template v-for="segment in segments" :key="segment.id">
          <circle v-if="segments.length === 1" r="97" :fill="segment.color" />
          <path v-else :d="segment.path" :fill="segment.color" class="wheel__segment" />
        </template>
        <g v-for="segment in segments.filter((entry) => entry.share > 0.035)" :key="segment.id" :transform="`rotate(${segment.middle - 90})`">
          <text x="90" class="wheel__name">{{ segment.name }}</text>
        </g>
        <circle v-for="peg in PEGS" :key="peg" cx="0" cy="-99" r="1.4" class="wheel__peg" :transform="`rotate(${peg * 360 / PEGS})`" />
      </g>
      <circle r="13" class="wheel__hub" />
      <path d="M0 -6 L5 0 L0 6 L-5 0 Z" class="wheel__gem" />
    </svg>
  </figure>
</template>

<script setup lang="ts">
import { sumOf } from '~/utils/prizePoolCalc'
import type { PrizePoolTicket } from '~/utils/prizePoolDraft'

const props = defineProps<{
  tickets: PrizePoolTicket[]
  names: (id: string) => string
  colors: Map<string, string>
  sound: boolean
}>()

const PEGS = 24
const SPIN_MS = 6000
const rotation = ref(0)

const point = (degrees: number) => {
  const angle = (degrees - 90) * Math.PI / 180
  return `${(97 * Math.cos(angle)).toFixed(3)} ${(97 * Math.sin(angle)).toFixed(3)}`
}

/** Clockwise from the top, each as wide as its share of the tickets. */
const segments = computed(() => {
  const total = sumOf(props.tickets.map((ticket) => ticket.credits))
  let start = 0
  return props.tickets.map((ticket) => {
    const share = ticket.credits / total
    const end = start + share * 360
    const segment = {
      id: ticket.player,
      name: props.names(ticket.player),
      color: props.colors.get(ticket.player) ?? '#7a5a2c',
      share,
      percent: formatShare(share),
      middle: (start + end) / 2,
      path: `M0 0 L${point(start)} A97 97 0 ${share > 0.5 ? 1 : 0} 1 ${point(end)} Z`,
    }
    start = end
    return segment
  })
})

let audio: AudioContext | undefined
let frame = 0
let finish: (() => void) | undefined

function note(frequency: number, length: number, peak: number, delay = 0) {
  if (!props.sound || !audio) return
  const at = audio.currentTime + delay
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  oscillator.type = 'triangle'
  oscillator.frequency.value = frequency
  gain.gain.setValueAtTime(peak, at)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  oscillator.connect(gain).connect(audio.destination)
  oscillator.start(at)
  oscillator.stop(at + length)
}

/** Turns until the drawn ticket (counted from the top, clockwise) stands at the pointer. */
function spin(ticket: number): Promise<void> {
  const total = sumOf(props.tickets.map((entry) => entry.credits))
  const from = rotation.value % 360
  const to = 360 * 7 - (ticket + 0.5) / total * 360
  const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SPIN_MS
  if (props.sound) audio ??= new AudioContext()

  return new Promise((resolve) => {
    // The timer ends it even in a tab in the background, where no frames are drawn.
    const timer = setTimeout(() => finish?.(), duration + 150)
    finish = () => {
      finish = undefined
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      rotation.value = to
      ;[523, 659, 784, 1047].forEach((frequency, index) => note(frequency, 0.5, 0.12, index * 0.11))
      resolve()
    }
    const begin = performance.now()
    let peg = Math.floor(from / (360 / PEGS))
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, now - begin) / duration)
      rotation.value = from + (to - from) * (1 - (1 - progress) ** 4)
      const passed = Math.floor(rotation.value / (360 / PEGS))
      if (passed !== peg) note(1500, 0.03, 0.05)
      peg = passed
      if (progress < 1) frame = requestAnimationFrame(step)
      else finish?.()
    }
    if (duration) frame = requestAnimationFrame(step)
    else finish()
  })
}

onBeforeUnmount(() => {
  // Leaving the tab mid-spin: the draw counts all the same.
  audio?.close().catch(() => {})
  audio = undefined
  finish?.()
})

defineExpose({ spin })
</script>

<style lang="scss" scoped>
.wheel {
  position: relative;
  width: min(100%, 420px);
  margin: 0 auto;

  svg {
    display: block;
    width: 100%;
    filter: drop-shadow(0 14px 30px rgba(0, 0, 0, 0.8));
  }
}

.wheel__pointer {
  position: absolute;
  top: -4px;
  left: 50%;
  z-index: 1;
  width: 22px;
  height: 26px;
  transform: translateX(-50%);
  background: linear-gradient(180deg, $color-accent-light, $color-accent);
  clip-path: polygon(0 0, 100% 0, 50% 100%);
}

.wheel__rim {
  fill: #0a0908;
  stroke: $color-accent;
  stroke-width: 1.5;
}

.wheel__segment {
  stroke: #0a0908;
  stroke-width: 0.8;
}

.wheel__name {
  fill: #0a0908;
  font-family: $font-family-ui;
  font-size: 8px;
  font-weight: $font-weight-semibold;
  text-anchor: end;
  dominant-baseline: central;
}

.wheel__peg {
  fill: $color-accent-light;
}

.wheel__hub {
  fill: #14110e;
  stroke: $color-accent;
}

.wheel__gem {
  fill: $color-accent;
}
</style>
