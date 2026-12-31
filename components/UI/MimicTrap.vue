<template>
  <Teleport to="body">
    <div
      class="mimic-trap" role="alert" aria-live="assertive"
      @pointerdown.prevent.stop @click.prevent.stop @wheel.prevent @touchmove.prevent @contextmenu.prevent
    >
      <p class="mimic-trap__text">{{ TRAP_TEXT }}</p>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { TRAP_TEXT } from '~/utils/mimic'

/**
 * YOU SHOULD'VE CHECKED FOR TRAPS (utils/mimic): while it is shown the app is frozen: black, every
 * key held back but reload, the red words coming up slowly. pages/shop takes it away after TRAP_MS.
 */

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
  document.documentElement.classList.add('mimic-held')
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', holdKeys, true)
  window.removeEventListener('keyup', holdKeys, true)
  document.documentElement.classList.remove('mimic-held')
})
</script>

<style scoped>
.mimic-trap {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: grid;
  place-items: center;
  padding: 2rem;
  background: #000;
  cursor: none;
  user-select: none;
  animation: mimic-snap 0.12s steps(1) both;
}

.mimic-trap__text {
  margin: 0;
  max-width: 40rem;
  color: #b3070c;
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(1.6rem, 4.5vw, 3.2rem);
  font-style: italic;
  letter-spacing: 0.04em;
  text-align: center;
  text-shadow: 0 0 18px rgb(179 7 12 / 55%);
  opacity: 0;
  filter: blur(6px);
  animation: mimic-rise 4.5s ease-in 0.9s forwards;
}

@keyframes mimic-snap {
  from { background: #1a0000; }
  to { background: #000; }
}

@keyframes mimic-rise {
  to {
    opacity: 1;
    filter: blur(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .mimic-trap__text {
    filter: none;
    animation-duration: 2.5s;
  }
}
</style>

<style>
html.mimic-held,
html.mimic-held body {
  overflow: hidden !important;
}
</style>
