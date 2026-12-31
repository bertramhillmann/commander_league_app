<template>
  <section class="ice" aria-label="Ice">
    <!-- Shared paint for every marker. -->
    <svg class="ice__defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="mlice-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#f4fdff" />
          <stop offset="0.35" stop-color="#a9e4fb" />
          <stop offset="0.75" stop-color="#4b9fd6" />
          <stop offset="1" stop-color="#1d4f86" />
        </linearGradient>
        <linearGradient id="mlice-shade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#0d2f5c" stop-opacity="0.55" />
          <stop offset="1" stop-color="#0d2f5c" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="mlice-shine" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ffffff" stop-opacity="0.95" />
          <stop offset="1" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
        <radialGradient id="mlice-glow" cx="0.5" cy="0.6" r="0.5">
          <stop offset="0" stop-color="#bff0ff" stop-opacity="0.75" />
          <stop offset="1" stop-color="#bff0ff" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="mlice-frost" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="#ffffff" />
          <stop offset="0.7" stop-color="#d4f3ff" />
          <stop offset="1" stop-color="#7cc4ea" stop-opacity="0" />
        </radialGradient>
      </defs>
    </svg>

    <ul class="ice__rows">
      <li v-for="(state, index) in markers" :key="index" class="ice__cell">
        <button
          type="button" class="ice__marker" :class="`ice__marker--${state}`"
          :style="{ '--tilt': `${tilts[index]}deg`, '--delay': `${(index % 10) * 0.21}s` }"
          :disabled="state !== 'whole'" :aria-label="state === 'whole' ? 'Ice' : 'Broken ice'"
          @click="shatter(index)"
        >
          <svg viewBox="0 0 60 96" aria-hidden="true" focusable="false">
            <!-- Cold light under the ice, and the frost it stands in. -->
            <ellipse cx="30" cy="62" rx="30" ry="34" fill="url(#mlice-glow)" class="ice__glow" />
            <ellipse cx="30" cy="88" rx="24" ry="6" fill="url(#mlice-frost)" />
            <g class="ice__crystal">
              <!-- Side shards. -->
              <polygon points="12,86 5,58 12,46 19,60 20,86" fill="url(#mlice-body)" stroke="#e8fbff" stroke-width="0.8" />
              <polygon points="5,58 12,46 12,86" fill="url(#mlice-shade)" />
              <polygon points="41,86 42,62 50,52 56,66 50,87" fill="url(#mlice-body)" stroke="#e8fbff" stroke-width="0.8" />
              <polygon points="50,52 56,66 50,87" fill="url(#mlice-shade)" opacity="0.7" />
              <!-- The great crystal, cut in facets. -->
              <polygon points="30,3 44,24 41,80 30,90 19,80 16,24" fill="url(#mlice-body)" stroke="#f2fdff" stroke-width="1" />
              <polygon points="30,3 16,24 19,80 30,90" fill="url(#mlice-shade)" />
              <polygon points="30,3 36,22 30,90" fill="#ffffff" opacity="0.18" />
              <polyline points="30,3 30,90" stroke="#ffffff" stroke-opacity="0.55" stroke-width="0.7" fill="none" />
              <polyline points="16,24 30,32 44,24" stroke="#ffffff" stroke-opacity="0.6" stroke-width="0.7" fill="none" />
              <polygon points="31,8 39,24 33,46" fill="url(#mlice-shine)" />
              <!-- A rune frozen inside. -->
              <path d="M30 44 V66 M23 50 L37 60 M37 50 L23 60" stroke="#e9fbff" stroke-opacity="0.75" stroke-width="1.3" stroke-linecap="round" class="ice__rune" />
              <!-- Glints. -->
              <path d="M38 14 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2z" fill="#ffffff" class="ice__glint" />
              <circle cx="22" cy="70" r="1" fill="#ffffff" opacity="0.8" />
            </g>
            <!-- Cracks, drawn the moment it is struck. -->
            <g v-if="state !== 'whole'" class="ice__cracks" stroke="#ffffff" stroke-width="1.2" fill="none" stroke-linecap="round">
              <polyline points="30,40 26,52 31,60 24,74" />
              <polyline points="30,40 37,49 33,58 40,70" />
              <polyline points="26,52 18,56" />
              <polyline points="33,58 43,60" />
              <polyline points="30,40 29,26 34,16" />
            </g>
            <!-- What flies off. -->
            <g v-if="state !== 'whole'" class="ice__shards">
              <polygon v-for="(shard, s) in SHARDS" :key="s" :points="shard.points" fill="url(#mlice-body)" stroke="#f2fdff" stroke-width="0.6"
                       :style="{ '--dx': `${shard.dx}px`, '--dy': `${shard.dy}px`, '--spin': `${shard.spin}deg` }" />
            </g>
            <!-- The stump that stays. -->
            <polygon v-if="state === 'broken'" points="20,88 22,80 27,83 31,77 35,82 39,79 41,88" fill="url(#mlice-body)" opacity="0.7" />
          </svg>
        </button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

/**
 * THE FORGOTTEN GOD (unlock 'maritlage', server/utils/maritlage): 20 ice markers in place of the
 * league's time bars (pages/dashboard). A click breaks one; all broken, the server is asked for
 * the unlock. gone: the ice is not (or no longer) on offer, the bars come back.
 */
const COUNT = 20
const BREAK_MS = 700

const emit = defineEmits<{ gone: [] }>()

type IceState = 'whole' | 'breaking' | 'broken'
const markers = ref<IceState[]>(Array.from({ length: COUNT }, () => 'whole'))
// Each crystal leans a little its own way.
const tilts = Array.from({ length: COUNT }, (_, index) => ((index * 37) % 11) - 5)
const allBroken = computed(() => markers.value.every(state => state === 'broken'))
let claimed = false

const SHARDS = [
  { points: '30,3 38,18 28,24', dx: 6, dy: -38, spin: 70 },
  { points: '16,24 28,24 22,44', dx: -30, dy: -16, spin: -120 },
  { points: '38,18 44,24 40,44 30,40', dx: 30, dy: -20, spin: 110 },
  { points: '19,56 30,40 26,66', dx: -26, dy: 12, spin: -80 },
  { points: '30,40 41,50 40,70 31,62', dx: 28, dy: 16, spin: 95 },
  { points: '19,80 26,66 30,90', dx: -16, dy: 30, spin: -50 },
  { points: '31,62 40,70 41,80 30,90', dx: 18, dy: 32, spin: 60 },
  { points: '5,58 12,46 19,60', dx: -36, dy: -4, spin: -150 },
  { points: '42,62 50,52 56,66', dx: 38, dy: -6, spin: 140 },
]

// A short crack of breaking ice, made here: filtered noise that dies away fast.
let audio: AudioContext | null = null
function crackSound() {
  try {
    audio ??= new AudioContext()
    const length = Math.floor(audio.sampleRate * 0.25)
    const buffer = audio.createBuffer(1, length, audio.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 6)
    const source = audio.createBufferSource()
    source.buffer = buffer
    const filter = audio.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.value = 2200
    const gain = audio.createGain()
    gain.gain.value = 0.35
    source.connect(filter).connect(gain).connect(audio.destination)
    source.start()
  } catch {
    // No sound, then.
  }
}

function shatter(index: number) {
  if (markers.value[index] !== 'whole') return
  markers.value[index] = 'breaking'
  crackSound()
  setTimeout(() => {
    markers.value[index] = 'broken'
    if (allBroken.value) void claim()
  }, BREAK_MS)
}

async function claim() {
  if (claimed) return
  claimed = true
  try {
    await $fetch('/api/unlocks/maritlage', { method: 'POST' })
  } catch {
    // The god stays forgotten.
  }
  setTimeout(() => emit('gone'), 1500)
}

onMounted(async () => {
  try {
    const { free } = await $fetch<{ free: boolean }>('/api/unlocks/maritlage')
    if (!free) emit('gone')
  } catch {
    emit('gone')
  }
})
</script>

<style lang="scss" scoped>
.ice {
  position: relative;
  z-index: 1;
  width: min(100%, 72rem);
  margin: 0 auto $spacing-12;

  &__defs {
    position: absolute;
    width: 0;
    height: 0;
    overflow: hidden;
  }

  &__rows {
    display: grid;
    grid-template-columns: repeat(10, minmax(0, 1fr));
    gap: $spacing-4 $spacing-2;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__cell {
    display: flex;
    justify-content: center;
  }

  &__marker {
    width: min(100%, 4rem);
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    transform: rotate(var(--tilt));
    filter: drop-shadow(0 0 6px rgb(150 220 255 / 35%));
    transition: filter 0.2s ease, transform 0.2s ease;

    svg {
      display: block;
      width: 100%;
      height: auto;
      overflow: visible;
    }

    &:hover:not(:disabled),
    &:focus-visible {
      filter: drop-shadow(0 0 12px rgb(170 230 255 / 75%));
      transform: rotate(var(--tilt)) translateY(-2px);
    }

    &:focus-visible {
      outline: 2px solid rgb(190 235 255 / 80%);
      outline-offset: 4px;
    }

    &:disabled {
      cursor: default;
    }
  }

  &__glow {
    animation: ice-breathe 4.2s ease-in-out var(--delay) infinite;
  }

  &__glint {
    transform-box: fill-box;
    transform-origin: center;
    animation: ice-glint 3.6s ease-in-out var(--delay) infinite;
  }

  &__marker--breaking &__crystal {
    animation: ice-shudder 0.15s linear, ice-vanish 0.05s linear 0.15s forwards;
  }

  &__marker--broken &__crystal,
  &__marker--broken &__glow,
  &__marker--broken &__cracks {
    display: none;
  }

  &__cracks polyline {
    stroke-dasharray: 40;
    stroke-dashoffset: 40;
    animation: ice-crack 0.14s ease-out forwards;
  }

  &__marker--breaking &__cracks {
    animation: ice-vanish 0.05s linear 0.15s forwards;
  }

  &__shards polygon {
    opacity: 0;
    transform-box: fill-box;
    transform-origin: center;
  }

  &__marker--breaking &__shards polygon {
    animation: ice-fly 0.55s cubic-bezier(0.2, 0.7, 0.4, 1) 0.15s forwards;
  }
}

@keyframes ice-breathe {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}

@keyframes ice-glint {
  0%, 70%, 100% { opacity: 0; transform: scale(0.4) rotate(0deg); }
  80% { opacity: 1; transform: scale(1.1) rotate(45deg); }
}

@keyframes ice-shudder {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-1.5px); }
  75% { transform: translateX(1.5px); }
}

@keyframes ice-crack {
  to { stroke-dashoffset: 0; }
}

@keyframes ice-vanish {
  to { opacity: 0; }
}

@keyframes ice-fly {
  0% { opacity: 1; transform: translate(0, 0) rotate(0deg); }
  100% { opacity: 0; transform: translate(var(--dx), calc(var(--dy) + 24px)) rotate(var(--spin)); }
}

@media (prefers-reduced-motion: reduce) {
  .ice__glow,
  .ice__glint {
    animation: none;
  }
}
</style>
