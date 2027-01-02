<template>
  <!-- THE QUIET PLACE (composables/unlocks/useQuiet): it was let in. -->
  <Transition name="quiet-dark">
    <div v-if="quietDark" class="quiet-dark" aria-hidden="true" />
  </Transition>
</template>

<script setup lang="ts">
import { quietDark } from '~/composables/unlocks/useQuiet'
</script>

<style lang="scss" scoped>
.quiet-dark {
  position: fixed;
  inset: 0;
  z-index: 9600;
  background: #000;
  pointer-events: all;
}

.quiet-dark-enter-active {
  transition: opacity 0.35s ease-in;
}

.quiet-dark-leave-active {
  transition: opacity 1.2s ease-out;
}

.quiet-dark-enter-from,
.quiet-dark-leave-to {
  opacity: 0;
}
</style>
