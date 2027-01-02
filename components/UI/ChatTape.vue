<template>
  <!-- YOU ARE DEAD (composables/unlocks/useSamara): the tape, a message that reads like a link. -->
  <button type="button" class="chat-tape" @click="watchTape">
    <svg class="chat-tape__icon" viewBox="0 0 32 20" aria-hidden="true">
      <rect x="1" y="1" width="30" height="18" rx="2" fill="#1b1916" stroke="currentColor" stroke-width="1.4" />
      <rect x="6" y="4" width="20" height="5" rx="1" fill="#d8d0bf" />
      <circle cx="10.5" cy="13" r="3" fill="none" stroke="currentColor" stroke-width="1.4" />
      <circle cx="21.5" cy="13" r="3" fill="none" stroke="currentColor" stroke-width="1.4" />
      <path d="M13.5 13h5" stroke="currentColor" stroke-width="1.4" />
    </svg>
    <span class="chat-tape__link">{{ text }}</span>
  </button>
</template>

<script setup lang="ts">
import { watchTape } from '~/composables/unlocks/useSamara'

defineProps<{ text: string }>()
</script>

<style lang="scss" scoped>
.chat-tape {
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
}

.chat-tape__icon {
  flex: none;
  width: 2em;
  height: 1.25em;
  color: #8a8172;
}

.chat-tape__link {
  color: #7fb2ff;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.chat-tape:hover .chat-tape__link,
.chat-tape:focus-visible .chat-tape__link {
  color: #a9cbff;
}
</style>
