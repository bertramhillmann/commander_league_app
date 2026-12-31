<template>
  <div v-if="floating || popping" class="balloon-anchor">
    <button
      type="button"
      class="balloon"
      :class="{ 'balloon--popping': popping }"
      aria-label="A red balloon"
      :disabled="popping"
      @click="pop"
    >
      <svg class="balloon__art" viewBox="0 0 40 120" aria-hidden="true">
        <path class="balloon__string" d="M20 47 C 14 62, 26 74, 19 88 S 22 108, 20 120" />
        <path class="balloon__knot" d="M17 47 L23 47 L20 42 Z" />
        <ellipse class="balloon__body" cx="20" cy="22" rx="16" ry="20" />
        <ellipse class="balloon__shine" cx="13" cy="14" rx="3.5" ry="6" transform="rotate(-25 13 14)" />
      </svg>
    </button>
  </div>
</template>

<script setup lang="ts">
/**
 * WE ALL FLOAT DOWN HERE (server/utils/pennywise): a red balloon over the footer, at the end of
 * the whole game list. Asks the server once whether it floats (30 league games, icon free);
 * clicked, it pops and the first player gets the unlock.
 */
const floating = ref(false)
const popping = ref(false)

onMounted(async () => {
  if (isUnlockFound('pennywise')) return // somebody has it already
  const status = await $fetch<{ free: boolean }>('/api/unlocks/pennywise').catch(() => null)
  floating.value = Boolean(status?.free)
})

function pop() {
  if (popping.value) return
  popping.value = true
  floating.value = false
  if (!isUnlockFound('pennywise')) void $fetch('/api/unlocks/pennywise', { method: 'POST' }).catch(() => {})
  setTimeout(() => { popping.value = false }, 450)
}

// Somebody else popped it meanwhile (realtime unlock.found): it floats away here too.
watch(() => isUnlockFound('pennywise'), (found) => {
  if (found) floating.value = false
})
</script>

<style lang="scss" scoped>
// Ties to the footer: the string runs down through the page's bottom padding to its top edge.
.balloon-anchor {
  position: relative;
  height: 4rem;
  pointer-events: none;
}

.balloon {
  position: absolute;
  right: 6%;
  bottom: calc(-1 * #{$spacing-8});
  width: 1.6rem;
  height: 4.8rem;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  pointer-events: auto;
  transform-origin: 50% 100%;
  animation: balloon-sway 5.5s ease-in-out infinite;

  &__art {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
    animation: balloon-bob 3.2s ease-in-out infinite;
  }

  &__string {
    fill: none;
    stroke: rgba(#e8e2d0, 0.55);
    stroke-width: 0.8;
  }

  &__knot,
  &__body {
    fill: #c8102e;
  }

  &__body {
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.5));
  }

  &__shine {
    fill: rgba(255, 255, 255, 0.35);
  }

  &:focus-visible {
    outline: 1px solid $color-accent;
    outline-offset: 2px;
  }

  &--popping {
    animation: none;

    .balloon__art {
      transform-origin: 50% 18%;
      animation: balloon-pop 0.4s ease-out forwards;
    }
  }
}

@keyframes balloon-sway {
  0%, 100% { transform: rotate(-3deg); }
  50% { transform: rotate(3deg); }
}

@keyframes balloon-bob {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}

@keyframes balloon-pop {
  0% { transform: scale(1); opacity: 1; }
  40% { transform: scale(1.35); opacity: 0.9; }
  100% { transform: scale(1.6); opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .balloon,
  .balloon__art {
    animation: none;
  }

  .balloon--popping .balloon__art {
    animation: none;
    opacity: 0;
  }
}
</style>
