<template>
  <!-- WHY CAN'T YOU BE NORMAL?! (composables/unlocks/useBabadook): he stands at the bottom of the screen. Don't click him. -->
  <Transition name="babadook">
    <img
      v-if="babadookPhase === 'here'"
      :src="babadookImage"
      alt=""
      class="babadook"
      :style="{ left: `${babadookSpot}%` }"
      draggable="false"
      @click="clickedBabadook"
    >
  </Transition>
</template>

<script setup lang="ts">
import babadookImage from '~/assets/img/player_icons/babadook.png'
import { babadookPhase, babadookSpot, clickedBabadook } from '~/composables/unlocks/useBabadook'
</script>

<style lang="scss" scoped>
.babadook {
  position: fixed;
  bottom: -3vh;
  z-index: 9300;
  height: min(38vh, 340px);
  width: auto;
  cursor: default;
  user-select: none;
  transition: left 0.9s ease;
  animation: babadook-sway 5s ease-in-out infinite;
  filter: drop-shadow(0 0 18px rgba(0, 0, 0, 0.8));
}

@keyframes babadook-sway {
  0%, 100% { transform: translateY(0) rotate(-1deg); }
  50% { transform: translateY(1.5vh) rotate(1deg); }
}

.babadook-enter-active {
  transition: opacity 1.6s ease;
}

.babadook-leave-active {
  transition: opacity 2.5s ease;
}

.babadook-enter-from,
.babadook-leave-to {
  opacity: 0;
}
</style>
