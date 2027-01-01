<script setup lang="ts">
import type { LifePing } from '~/utils/play'

// The icon of a ping button in the table bar: a skull for Ping all (it hits everyone, you too),
// a drop of blood for Ping opponents. Shown on the log lines those buttons made.
defineProps<{ kind: LifePing }>()
</script>

<template>
  <svg v-if="kind === 'all'" class="ping-icon" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M8 1C4.4 1 2 3.5 2 6.8c0 1.9 0.8 3.2 2 4.1V13.4c0 0.6 0.4 1 1 1h6c0.6 0 1-0.4 1-1v-2.5c1.2-0.9 2-2.2 2-4.1C14 3.5 11.6 1 8 1Z" fill="#ece5d3" stroke="#5a4f3c" stroke-width="0.7" />
    <ellipse cx="5.6" cy="7.2" rx="1.7" ry="1.9" fill="#1a0705" />
    <ellipse cx="10.4" cy="7.2" rx="1.7" ry="1.9" fill="#1a0705" />
    <path d="M8 9.3l-1 1.7h2Z" fill="#1a0705" />
    <path d="M6.5 12.3v2.1M8 12.3v2.1M9.5 12.3v2.1" stroke="#5a4f3c" stroke-width="0.7" />
  </svg>
  <svg v-else class="ping-icon" viewBox="0 0 12 16" aria-hidden="true">
    <path d="M6 0.8C6 0.8 1.2 7 1.2 10.2a4.8 4.8 0 0 0 9.6 0C10.8 7 6 0.8 6 0.8Z" fill="#b3120d" stroke="#ff6b57" stroke-width="0.7" />
    <path d="M3.6 10.4c0 1.3 0.9 2.3 2 2.5" fill="none" stroke="#ffb3a6" stroke-width="0.9" stroke-linecap="round" opacity="0.8" />
  </svg>
</template>

<style scoped>
.ping-icon {
  display: inline-block;
  width: auto;
  height: 1.05em;
  margin-right: 4px;
  vertical-align: -0.15em;
}
</style>
