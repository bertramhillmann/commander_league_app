<template>
  <!-- Two Looster packs fanned out, in the shop's colours (see introduction/Looster). -->
  <svg
    class="looster-icon"
    :class="{ 'looster-icon--animated': animated }"
    viewBox="3 2 26 24"
    :width="Math.round(size * 26 / 24)"
    :height="size"
    aria-hidden="true"
  >
    <g v-for="side in ['back', 'front']" :key="side" class="looster-icon__pack" :class="`looster-icon__pack--${side}`">
      <rect class="looster-icon__body" x="10.5" y="5" width="11" height="17" rx="1" />
      <rect class="looster-icon__crimp" x="11" y="5.5" width="10" height="1.6" />
      <rect class="looster-icon__crimp" x="11" y="19.9" width="10" height="1.6" />
      <path class="looster-icon__sheen" d="M10.5 15L17.5 5H20L10.5 18.5z" />
      <path class="looster-icon__glyph" d="M16 10.4Q16.45 13.05 19 13.5Q16.45 13.95 16 16.6Q15.55 13.95 13 13.5Q15.55 13.05 16 10.4z" />
    </g>
  </svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  /** Height in px. */
  size?: number
  /** Now and then the packs fan out further and the front one glints, to draw the eye. */
  animated?: boolean
}>(), { size: 20, animated: false })
</script>

<style lang="scss" scoped>
.looster-icon {
  display: inline-block;
  flex-shrink: 0;
  overflow: visible;
  vertical-align: middle;
}

.looster-icon__pack {
  transform-box: view-box;
  transform-origin: 16px 25px;

  &--back {
    transform: translateX(-2.5px) rotate(-14deg);
    opacity: 0.85;
  }

  &--front {
    transform: translateX(2.5px) rotate(10deg);
  }
}

.looster-icon__body {
  fill: #6e0909;
  stroke: $color-accent;
  stroke-width: 0.9;
}

.looster-icon__pack--back .looster-icon__body {
  fill: #4a0606;
}

.looster-icon__crimp {
  fill: rgba($color-accent, 0.45);
}

.looster-icon__sheen {
  fill: rgba(255, 255, 255, 0.1);
}

.looster-icon__glyph {
  fill: $color-accent;
  transform-box: fill-box;
  transform-origin: center;
}

// Rests most of the time, then fans out and springs back, the front pack's star flaring.
.looster-icon--animated {
  .looster-icon__pack--back {
    animation: looster-fan-back 4.8s ease-in-out infinite;
  }

  .looster-icon__pack--front {
    animation: looster-fan-front 4.8s ease-in-out infinite;
  }

  .looster-icon__pack--front .looster-icon__glyph {
    animation: looster-glint 4.8s ease-in-out infinite;
  }
}

@keyframes looster-fan-back {
  0%, 72%, 100% { transform: translateX(-2.5px) rotate(-14deg); }
  80% { transform: translate(-4px, -0.5px) rotate(-26deg); }
  88% { transform: translateX(-2.2px) rotate(-11deg); }
  94% { transform: translateX(-2.6px) rotate(-15deg); }
}

@keyframes looster-fan-front {
  0%, 72%, 100% { transform: translateX(2.5px) rotate(10deg); }
  80% { transform: translate(4px, -1.5px) rotate(22deg); }
  88% { transform: translateX(2.2px) rotate(7deg); }
  94% { transform: translateX(2.6px) rotate(11deg); }
}

@keyframes looster-glint {
  0%, 74%, 100% {
    transform: scale(1);
    filter: none;
  }
  82% {
    transform: scale(1.5) rotate(45deg);
    filter: drop-shadow(0 0 1.5px #fff6dc);
  }
  90% {
    transform: scale(1) rotate(90deg);
    filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .looster-icon--animated .looster-icon__pack,
  .looster-icon--animated .looster-icon__glyph {
    animation: none;
  }
}
</style>
