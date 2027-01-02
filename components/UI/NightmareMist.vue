<template>
  <Teleport to="body">
    <!-- NIGHTMARE WEAVER (composables/unlocks/useNightmare): black mist over everything for MIST_MS, clicks held. -->
    <div class="nightmare-mist" aria-hidden="true" @pointerdown.prevent.stop @click.prevent.stop>
      <span
        v-for="(wisp, index) in wisps"
        :key="index"
        class="nightmare-mist__wisp"
        :style="{
          left: `${wisp.left}%`,
          top: `${wisp.top}%`,
          width: `${wisp.size}vmax`,
          height: `${wisp.size}vmax`,
          animationDelay: `${wisp.delay}s`,
          '--dx': `${wisp.dx}vmax`,
          '--dy': `${wisp.dy}vmax`,
        }"
      />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
// Rolled once when the mist rises: smoke from all sides, drifting as it thickens and thins.
const wisps = Array.from({ length: 12 }, () => ({
  left: Math.random() * 100,
  top: Math.random() * 100,
  size: 35 + Math.random() * 45,
  delay: Math.random() * 0.3,
  dx: (Math.random() - 0.5) * 30,
  dy: (Math.random() - 0.5) * 30,
}))
</script>

<style scoped>
.nightmare-mist {
  position: fixed;
  inset: 0;
  z-index: 2147482500;
  overflow: hidden;
  cursor: wait;
  background: radial-gradient(ellipse at center, rgba(6, 2, 12, 0.7) 0%, rgba(0, 0, 0, 0.97) 75%);
  animation: nightmare-veil 2s ease-in-out forwards;
}

.nightmare-mist__wisp {
  position: absolute;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(10, 4, 18, 0.95) 0%, rgba(0, 0, 0, 0.75) 40%, transparent 70%);
  filter: blur(28px);
  opacity: 0;
  transform: translate(-50%, -50%) scale(0.3);
  animation: nightmare-wisp 1.7s ease-in-out forwards;
}

@keyframes nightmare-veil {
  0% { opacity: 0; }
  30% { opacity: 1; }
  75% { opacity: 1; }
  100% { opacity: 0; }
}

@keyframes nightmare-wisp {
  0% { opacity: 0; transform: translate(-50%, -50%) scale(0.3) rotate(0deg); }
  40% { opacity: 1; transform: translate(-50%, -50%) scale(1.3) rotate(25deg); }
  100% { opacity: 0; transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(2.2) rotate(60deg); }
}

@media (prefers-reduced-motion: reduce) {
  .nightmare-mist__wisp { display: none; }
}
</style>
