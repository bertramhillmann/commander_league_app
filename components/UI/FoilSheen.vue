<template>
  <span class="foil-sheen" :class="{ 'foil-sheen--tilted': tilted }" aria-hidden="true">
    <span class="foil-sheen__foil" />
    <span class="foil-sheen__glare" />
  </span>
</template>

<script setup lang="ts">
// Holographic foil over a card's art, the look of the stat cards (components/statistics/TableStatCards.vue).
// Covers its positioned parent. Reads --mx/--my from an ancestor (see useFoilTilt); without them it rests
// at a fixed spot and drifts slowly. `tilted`: the parent follows the pointer, so the sheen brightens on hover.
defineProps<{ tilted?: boolean }>()
</script>

<style lang="scss" scoped>
.foil-sheen {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;

  &__foil {
    // Larger than the card so the idle drift never shows an edge.
    position: absolute;
    inset: -12%;
    background-image:
      repeating-linear-gradient(
        115deg,
        hsl(0 90% 65%) 0%,
        hsl(50 95% 62%) 6%,
        hsl(110 80% 60%) 12%,
        hsl(180 90% 62%) 18%,
        hsl(230 90% 68%) 24%,
        hsl(290 85% 68%) 30%,
        hsl(360 90% 65%) 36%
      ),
      repeating-linear-gradient(25deg, rgba(255, 255, 255, 0.1) 0 1px, transparent 1px 4px);
    background-size: 220% 220%, 100% 100%;
    background-position: var(--mx, 40%) var(--my, 30%), 0 0;
    mix-blend-mode: color-dodge;
    opacity: 0.34;
    filter: saturate(0.85);
    transition: opacity 300ms ease-out;
    animation: foil-sheen-drift 9s ease-in-out infinite alternate;
  }

  &__glare {
    position: absolute;
    inset: 0;
    background: radial-gradient(circle at var(--mx, 35%) var(--my, 25%), rgba(255, 255, 255, 0.24), rgba(255, 255, 255, 0.04) 35%, transparent 60%);
    mix-blend-mode: soft-light;
    opacity: 0.8;
    transition: opacity 300ms ease-out;
  }

  // No drift while the sheen follows the pointer: a running animation inside a 3D-tilted card
  // makes Chrome raster the whole face at its unscaled size, so a zoomed card turns pixelated.
  *:hover > &--tilted &__foil {
    opacity: 0.5;
    animation: none;
  }

  *:hover > &--tilted &__glare {
    opacity: 1;
  }
}

@keyframes foil-sheen-drift {
  from { transform: translate(-6%, -4%); }
  to { transform: translate(6%, 4%); }
}

@media (prefers-reduced-motion: reduce) {
  .foil-sheen__foil {
    animation: none;
    transition: none;
  }

  .foil-sheen__glare {
    transition: none;
  }
}
</style>
