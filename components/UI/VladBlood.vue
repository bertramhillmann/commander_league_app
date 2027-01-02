<template>
  <!-- LET THE RIGHT ONE IN (composables/unlocks/useVlad): he was let in. Blood runs down the screen until it is red. -->
  <Transition name="vlad-blood">
    <div v-if="vladBlood" class="vlad-blood" aria-hidden="true">
      <div class="vlad-blood__flood" />
      <svg class="vlad-blood__drips" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <linearGradient id="vlad-drip" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#5c0000" />
            <stop offset="1" stop-color="#9e0b0b" />
          </linearGradient>
        </defs>
        <rect x="0" y="-2" width="100" height="6" fill="#5c0000" />
        <g v-for="drip in drips" :key="drip.x" class="vlad-blood__drip" :style="{ animationDelay: `${drip.delay}s`, animationDuration: `${drip.duration}s` }">
          <rect :x="drip.x - drip.width / 2" y="-100" :width="drip.width" height="100" fill="url(#vlad-drip)" />
          <ellipse :cx="drip.x" cy="0" :rx="drip.width * 0.9" :ry="drip.width * 1.4" fill="#9e0b0b" />
        </g>
      </svg>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { vladBlood } from '~/composables/unlocks/useVlad'

/** Streaks of blood across the width, each its own speed; new ones every time it starts. */
const drips = computed(() => {
  if (!vladBlood.value) return []
  return Array.from({ length: 34 }, (_, index) => ({
    x: (index + 0.2 + Math.random() * 0.6) * (100 / 34),
    width: 0.8 + Math.random() * 2.2,
    delay: Math.random() * 1.6,
    duration: 2.4 + Math.random() * 2.6,
  }))
})
</script>

<style lang="scss" scoped>
.vlad-blood {
  position: fixed;
  inset: 0;
  z-index: 9500;
  pointer-events: all;
  overflow: hidden;
}

.vlad-blood__flood {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, rgba(120, 0, 0, 0.55), rgba(60, 0, 0, 0.95));
  opacity: 0;
  animation: vlad-flood 6s ease-in forwards;
}

.vlad-blood__drips {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.vlad-blood__drip {
  transform: translateY(0);
  animation-name: vlad-drip;
  animation-timing-function: cubic-bezier(0.5, 0, 0.9, 0.6);
  animation-fill-mode: both;
}

@keyframes vlad-drip {
  from { transform: translateY(0); }
  to { transform: translateY(115px); }
}

@keyframes vlad-flood {
  0% { opacity: 0; }
  35% { opacity: 0.35; }
  100% { opacity: 1; }
}

.vlad-blood-leave-active {
  transition: opacity 1.2s ease;
}

.vlad-blood-leave-to {
  opacity: 0;
}
</style>
