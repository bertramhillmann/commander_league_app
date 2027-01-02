<template>
  <div class="level-zero" aria-hidden="true" @contextmenu.prevent @pointerdown.prevent @wheel.prevent @touchmove.prevent />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

// THE BACKROOMS (composables/unlocks/useBackrooms): level 0. Yellow, humming, and nothing to do here.
definePageMeta({ standalone: true })
useHead({ title: 'Level 0' })

const isReload = (event: KeyboardEvent) =>
  event.key === 'F5' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'r')

function holdKeys(event: KeyboardEvent) {
  if (isReload(event)) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

onMounted(() => {
  (document.activeElement as HTMLElement | null)?.blur?.()
  window.addEventListener('keydown', holdKeys, true)
  window.addEventListener('keyup', holdKeys, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', holdKeys, true)
  window.removeEventListener('keyup', holdKeys, true)
})
</script>

<style scoped>
.level-zero {
  position: fixed;
  inset: 0;
  background: #d6c66b;
  cursor: default;
  user-select: none;
  /* Old fluorescent tubes, now and then. */
  animation: level-zero-hum 9s steps(1) infinite;
}

@keyframes level-zero-hum {
  0%, 61%, 63%, 100% { filter: brightness(1); }
  62% { filter: brightness(0.93); }
}

@media (prefers-reduced-motion: reduce) {
  .level-zero {
    animation: none;
  }
}
</style>
