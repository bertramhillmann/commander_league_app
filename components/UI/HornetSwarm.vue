<template>
  <div v-if="ids.length" v-show="!atTable" class="swarm" :class="{ 'swarm--gone': gone }" aria-hidden="true">
    <div
      v-for="id in ids" :key="id" :ref="el => bind(id, el as HTMLElement | null)"
      class="swarm__hornet" @pointerdown.stop.prevent="split(id)"
    >
      <svg viewBox="0 0 32 32" class="swarm__body" focusable="false">
        <!-- Wings, beating. -->
        <ellipse class="swarm__wing swarm__wing--left" cx="10" cy="11" rx="7" ry="3.6" transform="rotate(-35 10 11)" />
        <ellipse class="swarm__wing swarm__wing--right" cx="22" cy="11" rx="7" ry="3.6" transform="rotate(35 22 11)" />
        <!-- Abdomen in stripes, with its sting. -->
        <path d="M16 29.5 L14.6 26.4 H17.4 Z" fill="#1b1206" />
        <ellipse cx="16" cy="20" rx="5.2" ry="7" fill="#f2b705" stroke="#1b1206" stroke-width="0.8" />
        <path d="M11.2 17.6 Q16 16.2 20.8 17.6 L20.9 19.4 Q16 18 11.1 19.4 Z" fill="#1b1206" />
        <path d="M11.3 21.4 Q16 20 20.7 21.4 L20.3 23.2 Q16 21.9 11.7 23.2 Z" fill="#1b1206" />
        <path d="M12.6 25 Q16 24 19.4 25 L18.4 26.4 Q16 25.8 13.6 26.4 Z" fill="#1b1206" />
        <!-- Thorax, head, eyes, feelers. -->
        <ellipse cx="16" cy="11.6" rx="3.6" ry="3.2" fill="#3a2a0c" stroke="#1b1206" stroke-width="0.6" />
        <circle cx="16" cy="6.6" r="2.9" fill="#f2b705" stroke="#1b1206" stroke-width="0.6" />
        <ellipse cx="14.5" cy="6" rx="1.1" ry="1.4" fill="#1b1206" />
        <ellipse cx="17.5" cy="6" rx="1.1" ry="1.4" fill="#1b1206" />
        <path d="M15 4 Q13.6 1.6 11.8 1.2 M17 4 Q18.4 1.6 20.2 1.2" stroke="#1b1206" stroke-width="0.7" fill="none" stroke-linecap="round" />
      </svg>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { isUnlockFound } from '~/composables/unlocks/useUnlocks'

/**
 * HORNET QUEEN (unlock 'hornet', server/utils/hornet): on 1 page load in 250 (not at a table) a
 * hornet flies over the page. A hornet clicked is four hornets; at HORNET_COUNT they are all gone
 * and the unlock is claimed. Positions live outside Vue and are written each frame, so hundreds fly
 * smoothly. Hidden (not stopped) while at a table. Mounted once in app.vue.
 */
const CHANCE = 1 / 250
const HORNET_COUNT = 300
const SPLIT = 4
const SIZE = 34
const GONE_MS = 700

type Hornet = { x: number, y: number, angle: number, spin: number, speed: number, el: HTMLElement | null }

const route = useRoute()
const { user } = useAuth()
const atTable = computed(() => route.path.startsWith('/play/table'))
const ids = shallowRef<number[]>([])
const gone = ref(false)
const hornets = new Map<number, Hornet>()
let nextId = 1
let frame = 0
let last = 0
let claimed = false

function bind(id: number, el: HTMLElement | null) {
  const hornet = hornets.get(id)
  if (hornet) hornet.el = el
}

function spawn(x: number, y: number, angle: number, speed: number) {
  const id = nextId++
  hornets.set(id, { x, y, angle, spin: (Math.random() - 0.5) * 4, speed, el: null })
  return id
}

function split(id: number) {
  const hornet = hornets.get(id)
  if (!hornet || gone.value) return
  hornets.delete(id)
  const base = Math.random() * Math.PI * 2
  const born = Array.from({ length: SPLIT }, (_, index) =>
    spawn(hornet.x, hornet.y, base + (index / SPLIT) * Math.PI * 2 + (Math.random() - 0.5) * 0.6, 260 + Math.random() * 80))
  ids.value = [...ids.value.filter(other => other !== id), ...born]
  if (ids.value.length >= HORNET_COUNT) void finish()
}

async function finish() {
  if (claimed) return
  claimed = true
  gone.value = true
  try {
    await $fetch('/api/unlocks/hornet', { method: 'POST' })
  } catch {
    // They flew off with it.
  }
  setTimeout(stop, GONE_MS)
}

function stop() {
  cancelAnimationFrame(frame)
  hornets.clear()
  ids.value = []
}

function fly(now: number) {
  const dt = Math.min(0.05, (now - (last || now)) / 1000)
  last = now
  const width = window.innerWidth - SIZE
  const height = window.innerHeight - SIZE
  for (const hornet of hornets.values()) {
    hornet.spin = Math.max(-4, Math.min(4, hornet.spin + (Math.random() - 0.5) * 18 * dt))
    hornet.angle += hornet.spin * dt
    // Bursts slow down to a buzzing cruise.
    hornet.speed += (150 - hornet.speed) * Math.min(1, dt * 1.5)
    hornet.x += Math.cos(hornet.angle) * hornet.speed * dt
    hornet.y += Math.sin(hornet.angle) * hornet.speed * dt
    if (hornet.x < 0 || hornet.x > width) {
      hornet.x = Math.max(0, Math.min(width, hornet.x))
      hornet.angle = Math.PI - hornet.angle
    }
    if (hornet.y < 0 || hornet.y > height) {
      hornet.y = Math.max(0, Math.min(height, hornet.y))
      hornet.angle = -hornet.angle
    }
    if (hornet.el) hornet.el.style.transform = `translate(${hornet.x}px, ${hornet.y}px) rotate(${hornet.angle + Math.PI / 2}rad)`
  }
  // Somebody else found it meanwhile: the swarm leaves.
  if (!claimed && isUnlockFound('hornet')) return stop()
  frame = requestAnimationFrame(fly)
}

onMounted(async () => {
  if (!user.value || atTable.value || isUnlockFound('hornet') || Math.random() >= CHANCE) return
  try {
    const { free } = await $fetch<{ free: boolean }>('/api/unlocks/hornet')
    if (!free) return
  } catch {
    return
  }
  ids.value = [spawn(Math.random() * (window.innerWidth - SIZE), Math.random() * (window.innerHeight - SIZE), Math.random() * Math.PI * 2, 150)]
  frame = requestAnimationFrame(fly)
})

onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<style scoped>
.swarm {
  position: fixed;
  inset: 0;
  z-index: 9000;
  overflow: hidden;
  pointer-events: none;
  transition: opacity 0.6s ease;
}

.swarm--gone {
  opacity: 0;
}

.swarm__hornet {
  position: absolute;
  left: 0;
  top: 0;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  pointer-events: auto;
  cursor: pointer;
  will-change: transform;
}

.swarm--gone .swarm__hornet {
  pointer-events: none;
}

.swarm__body {
  width: 24px;
  height: 24px;
  overflow: visible;
  filter: drop-shadow(0 2px 2px rgb(0 0 0 / 35%));
}

.swarm__wing {
  fill: rgb(225 240 255 / 55%);
  stroke: rgb(120 140 160 / 70%);
  stroke-width: 0.5;
  transform-box: fill-box;
  transform-origin: center;
  animation: swarm-buzz 0.06s linear infinite alternate;
}

@keyframes swarm-buzz {
  from { opacity: 0.95; }
  to { opacity: 0.35; }
}
</style>
