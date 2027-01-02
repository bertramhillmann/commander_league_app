<template>
  <!-- LET THE RIGHT ONE IN (composables/unlocks/useVlad): Vlad's door, a message that reads like a link. -->
  <button type="button" class="chat-door" :disabled="!vladHere" @click="letVladIn">
    <svg class="chat-door__icon" viewBox="0 0 20 28" aria-hidden="true">
      <path d="M2 27V6a8 5 0 0 1 16 0v21z" fill="#3a2418" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
      <path d="M5 24V8m10 16V8M5 14h10" stroke="#24150e" stroke-width="1.2" />
      <circle cx="14" cy="17" r="1.3" fill="#d2a44a" />
    </svg>
    <span class="chat-door__link">{{ text }}</span>
  </button>
</template>

<script setup lang="ts">
import { letVladIn, vladHere } from '~/composables/unlocks/useVlad'

defineProps<{ text: string }>()
</script>

<style lang="scss" scoped>
.chat-door {
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:disabled {
    cursor: default;
  }
}

.chat-door__icon {
  flex: none;
  width: 1.3em;
  height: 1.8em;
  color: #8a6a4a;
}

.chat-door__link {
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>
