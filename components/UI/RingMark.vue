<template>
  <!-- The One Ring after the name of whoever kept it (NAZGUL, server/utils/oneRing), on player cards. -->
  <svg v-if="bearer" class="ring-mark" viewBox="0 0 20 20" role="img" aria-label="Kept the One Ring">
    <title>Kept the One Ring</title>
    <ellipse cx="10" cy="10" rx="7.2" ry="6.4" fill="none" stroke="url(#ring-mark-gold)" stroke-width="2.6" />
    <ellipse cx="10" cy="10" rx="7.2" ry="6.4" fill="none" stroke="rgba(255, 120, 40, 0.55)" stroke-width="0.6" stroke-dasharray="1.2 1.6" />
    <defs>
      <linearGradient id="ring-mark-gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#fff1b8" />
        <stop offset="0.5" stop-color="#d9a930" />
        <stop offset="1" stop-color="#8a5a12" />
      </linearGradient>
    </defs>
  </svg>
</template>

<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

const props = defineProps<{ name: string }>()
const { ringBearer } = useUnlocks()
const bearer = computed(() => Boolean(ringBearer.value) && normalizeDeckIdentityKey(ringBearer.value!) === normalizeDeckIdentityKey(props.name))
</script>

<style lang="scss" scoped>
.ring-mark {
  display: inline-block;
  width: 0.95em;
  height: 0.95em;
  margin-left: 0.3em;
  vertical-align: -0.1em;
  filter: drop-shadow(0 0 3px rgba(255, 170, 60, 0.55));
}
</style>
