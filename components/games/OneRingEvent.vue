<template>
  <!-- THE ONE RING (server/utils/oneRing), for everyone at the table: dropped in time, it burns;
       kept, the table turns red and everyone sees it in that player's hand before it goes. -->
  <Teleport to="body">
    <Transition name="ring-event">
      <div v-if="shown?.outcome === 'dropped'" :key="shown.id" class="ring-burn" aria-live="polite">
        <div class="ring-burn__card">
          <img :src="shown.image" alt="The One Ring" class="ring-burn__img" draggable="false">
          <span class="ring-burn__glow" aria-hidden="true" />
        </div>
      </div>
      <div v-else-if="shown?.outcome === 'kept'" :key="shown.id" class="ring-kept" role="alert">
        <p class="ring-kept__message">{{ message }}</p>
        <img :src="shown.image" alt="The One Ring" class="ring-kept__card" draggable="false">
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import type { RingEvent } from '~/utils/play'

const props = defineProps<{ event?: RingEvent }>()

const BURN_MS = 2600
const KEPT_MS = 5000

const { displayName } = usePlayerNames()
const shown = ref<RingEvent | null>(null)
// The table sends it for a few seconds: each one plays once.
const played = new Set<string>()
let timer: ReturnType<typeof setTimeout> | undefined

const message = computed(() => (shown.value ? `${displayName(shown.value.by).toUpperCase()} KEPT THE RING FOR HIMSELF` : ''))

watch(() => props.event, (event) => {
  if (!event || played.has(event.id)) return
  played.add(event.id)
  shown.value = event
  clearTimeout(timer)
  timer = setTimeout(() => { shown.value = null }, event.outcome === 'dropped' ? BURN_MS : KEPT_MS)
}, { immediate: true })

onBeforeUnmount(() => clearTimeout(timer))
</script>

<style lang="scss" scoped>
.ring-burn,
.ring-kept {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  pointer-events: none;
}

// ── Dropped: the card burns away from the bottom up ─────────────────────────
.ring-burn__card {
  position: relative;
  width: min(240px, 42vw);
  aspect-ratio: 488 / 680;
  border-radius: 4.5%;
  animation: ring-burn-shake 0.18s linear infinite;
}

.ring-burn__img {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  mask-image: linear-gradient(to top, transparent 44%, #000 56%);
  mask-size: 100% 260%;
  mask-position: 0 100%;
  mask-repeat: no-repeat;
  animation: ring-burn-away 2.4s ease-in forwards;
}

.ring-burn__glow {
  position: absolute;
  inset: -12%;
  border-radius: 50%;
  background: radial-gradient(ellipse at 50% 85%, rgba(255, 200, 80, 0.85), rgba(255, 90, 20, 0.55) 35%, transparent 65%);
  mix-blend-mode: screen;
  filter: blur(6px);
  animation: ring-burn-glow 2.4s ease-in forwards;
}

@keyframes ring-burn-away {
  0% { mask-position: 0 100%; filter: brightness(1); }
  20% { filter: brightness(1.3) sepia(0.4); }
  100% { mask-position: 0 0; filter: brightness(1.8) sepia(1) saturate(2); }
}

@keyframes ring-burn-glow {
  0% { opacity: 0; transform: translateY(30%); }
  15% { opacity: 1; }
  85% { opacity: 1; }
  100% { opacity: 0; transform: translateY(-40%); }
}

@keyframes ring-burn-shake {
  0%, 100% { transform: translate(0, 0); }
  50% { transform: translate(0.6px, -0.6px); }
}

// ── Kept: the table turns red ───────────────────────────────────────────────
.ring-kept {
  grid-template-rows: auto auto;
  align-content: center;
  gap: 2rem;
  background: radial-gradient(ellipse at center, rgba(150, 0, 0, 0.55), rgba(70, 0, 0, 0.85));
  animation: ring-kept-pulse 1.6s ease-in-out infinite alternate;
}

.ring-kept__message {
  margin: 0;
  padding: 0 1rem;
  color: #ffe9d6;
  font-size: clamp(1.4rem, 4.2vw, 3.2rem);
  font-weight: 800;
  letter-spacing: 0.08em;
  text-align: center;
  text-shadow: 0 0 18px rgba(255, 60, 20, 0.9), 0 2px 0 #300;
}

.ring-kept__card {
  justify-self: center;
  width: min(220px, 40vw);
  border-radius: 4.5%;
  box-shadow: 0 0 40px 10px rgba(255, 140, 40, 0.6);
  animation: ring-kept-reveal 0.7s ease-out both;
}

@keyframes ring-kept-pulse {
  from { background-color: rgba(120, 0, 0, 0.2); }
  to { background-color: rgba(200, 0, 0, 0.35); }
}

@keyframes ring-kept-reveal {
  from { opacity: 0; transform: scale(0.6) rotate(-6deg); }
  to { opacity: 1; transform: scale(1) rotate(0); }
}

.ring-event-enter-active,
.ring-event-leave-active {
  transition: opacity 0.5s ease;
}

.ring-event-enter-from,
.ring-event-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .ring-burn__card,
  .ring-kept {
    animation: none;
  }
}
</style>
