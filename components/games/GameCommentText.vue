<template>
  <!-- One comment or chat message: [cards] show their picture on hover or tap, @players stand out. -->
  <span class="comment-text">
    <template v-for="(part, index) in parts" :key="index">
      <span
        v-if="part.card"
        class="comment-text__card"
        tabindex="0"
        @mouseenter="showCard(part.card, $event)"
        @mouseleave="hideCard"
        @focus="showCard(part.card, $event)"
        @blur="hideCard"
        @click.stop="showCard(part.card, $event)"
      >{{ part.text }}</span>
      <strong v-else-if="part.player" class="comment-text__player">{{ part.text }}</strong>
      <template v-else>{{ part.text }}</template>
    </template>

    <Teleport to="body">
      <span v-if="preview" class="comment-card-preview" :style="{ top: `${preview.y}px`, left: `${preview.x}px` }" aria-hidden="true">
        <img v-if="preview.image" :src="preview.image" alt="">
        <span v-else class="comment-card-preview__note">{{ preview.missing ? 'Card not found' : 'Loading card…' }}</span>
      </span>
    </Teleport>
  </span>
</template>

<script setup lang="ts">
import { fetchCardByName, getCardImageUrl } from '~/services/scryfallService'
import { splitCardReferences } from '~/utils/cardpool'
import type { GameCommentPart } from '~/utils/gameComments'

const props = defineProps<{
  text: string
  /** Internal names of the game's players. Without them (chat) an @ is plain text. */
  players?: string[]
}>()

const { splitComment } = useGameComments()
const { getCachedCommanderImage, getCommanderImage } = useImageCache()

const parts = computed<GameCommentPart[]>(() => (props.players ? splitComment(props.text, props.players) : splitCardReferences(props.text)))

const PREVIEW_WIDTH = 240
const PREVIEW_HEIGHT = 335
const MARGIN = 8

const preview = ref<{ card: string, x: number, y: number, image: string, missing: boolean } | null>(null)

/** Any card there is: one the catalog does not have yet is fetched from Scryfall, which takes a few seconds. */
async function loadImage(name: string) {
  const known = await getCommanderImage(name, 'normal').catch(() => null)
  if (known) return known
  const card = await fetchCardByName(name).catch(() => null)
  return card ? getCardImageUrl(card, 'normal') : null
}

/** Beside the card's name: above it when there is room, else below, always inside the window. */
async function showCard(card: string, event: Event) {
  if (preview.value?.card === card) return
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const x = Math.max(MARGIN, Math.min(rect.left, window.innerWidth - PREVIEW_WIDTH - MARGIN))
  const above = rect.top - PREVIEW_HEIGHT - MARGIN
  const y = above >= MARGIN ? above : Math.max(MARGIN, Math.min(rect.bottom + MARGIN, window.innerHeight - PREVIEW_HEIGHT - MARGIN))
  preview.value = { card, x, y, image: getCachedCommanderImage(card, 'normal') ?? '', missing: false }
  if (preview.value.image) return
  const image = await loadImage(card)
  // The pointer may have moved on to another card meanwhile.
  if (preview.value?.card === card) preview.value = { ...preview.value, image: image ?? '', missing: !image }
}

function hideCard() {
  preview.value = null
}
</script>

<style lang="scss" scoped>
.comment-text {
  overflow-wrap: anywhere;
}

.comment-text__card {
  color: $color-accent-light;
  text-decoration: underline dotted rgba($color-accent, 0.7);
  text-underline-offset: 3px;
  cursor: help;

  &:focus-visible {
    outline: 1px solid $color-accent;
    outline-offset: 2px;
  }
}

.comment-text__player {
  color: $color-accent;
  font-weight: $font-weight-semibold;
}

.comment-card-preview {
  position: fixed;
  // Above everything a comment can be shown in, the game popup (9000) included.
  z-index: 9200;
  display: block;
  width: 240px;
  pointer-events: none;

  img {
    display: block;
    width: 100%;
    border-radius: 12px;
    filter: drop-shadow(0 8px 24px rgba(0, 0, 0, 0.8));
  }
}

.comment-card-preview__note {
  display: block;
  padding: $spacing-2 $spacing-3;
  border: 1px solid rgba($color-accent, 0.35);
  background: rgba(10, 9, 8, 0.96);
  color: $color-text-muted;
  font-size: $font-size-sm;
}
</style>
