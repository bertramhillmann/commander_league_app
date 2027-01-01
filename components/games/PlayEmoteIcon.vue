<script setup lang="ts">
import { emoteInfo, type EmoteId } from '~/utils/play'

// An emote's picture: its card art, or its emoji when it has none. The place that shows it
// sets the picture's size with --emote-art and frames it; the emoji follows the font size.
const props = defineProps<{ emote: EmoteId }>()

const art = computed(() => emoteArt(props.emote))
</script>

<template>
  <img v-if="art" class="emote-icon emote-icon--art" :src="art" alt="" draggable="false">
  <span v-else class="emote-icon">{{ emoteInfo(emote).icon }}</span>
</template>

<style lang="scss" scoped>
.emote-icon--art {
  display: block;
  flex: none;
  width: var(--emote-art, 2em);
  height: var(--emote-art, 2em);
  object-fit: cover;
  user-select: none;
}
</style>
