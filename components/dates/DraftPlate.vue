<template>
  <article class="draft-plate" :class="{ 'draft-plate--bare': !draft.artwork }">
    <img v-if="draft.artwork" class="draft-plate__art" :src="eventArtworkUrl(draft.artwork)" alt="" loading="lazy" />
    <img
      v-else-if="draft.set"
      class="draft-plate__symbol"
      :src="`https://svgs.scryfall.io/sets/${draft.set}.svg`"
      alt=""
      @error="($event.target as HTMLImageElement).style.visibility = 'hidden'"
    />
    <span class="draft-plate__seal" title="Organised by the league">✦ League event</span>
    <div class="draft-plate__text">
      <p class="draft-plate__eyebrow">{{ draftKindLabel(draft.kind) }} {{ number }} of {{ MAX_DRAFT_EVENTS }}</p>
      <h3 class="draft-plate__title">{{ draft.setName || draft.set.toUpperCase() || 'Set to be announced' }}</h3>
      <p class="draft-plate__when"><slot /></p>
    </div>
  </article>
</template>

<script setup lang="ts">
import { draftKindLabel, eventArtworkUrl, MAX_DRAFT_EVENTS, type DraftEvent } from '~/utils/leagueEvents'

// A draft or sealed event with its artwork; the slot says when it is.
defineProps<{ draft: DraftEvent, number: number }>()
</script>

<style lang="scss" scoped>
.draft-plate {
  position: relative;
  display: flex;
  align-items: flex-end;
  aspect-ratio: 5 / 2;
  overflow: hidden;
  border: 1px solid rgba($color-accent, 0.75);
  background:
    radial-gradient(80% 120% at 85% 20%, rgba($color-primary, 0.28), transparent 70%),
    linear-gradient(160deg, #1a1512, #080707);
  box-shadow: $shadow-lg, inset 0 0 0 3px rgba(10, 9, 8, 0.9), inset 0 0 0 4px rgba($color-accent, 0.12);

  // Nothing but text and a symbol: no need for a picture's height.
  &--bare {
    aspect-ratio: auto;
    min-height: 9rem;
  }

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(0deg, rgba(5, 4, 4, 0.94), rgba(5, 4, 4, 0.55) 32%, transparent 68%);
  }

  &__art {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 30%;
  }

  &__symbol {
    position: absolute;
    top: 50%;
    right: $spacing-6;
    width: 5.5rem;
    height: 5.5rem;
    object-fit: contain;
    transform: translateY(-50%);
    // Scryfall's set symbols are black: light them up on the dark plate.
    filter: invert(0.85) sepia(0.6) saturate(2) hue-rotate(5deg);
    opacity: 0.5;
  }

  // Sanctioned by the league: a gilt seal in the corner, which player proposals never carry.
  &__seal {
    position: absolute;
    top: 0;
    right: $spacing-4;
    z-index: 2;
    padding: 4px 10px 5px;
    background: linear-gradient(180deg, $color-accent-light, $color-accent);
    color: $color-text-inverse;
    box-shadow: 0 6px 14px -6px rgba(0, 0, 0, 0.9);
    @include ui-label(0.6rem);
    letter-spacing: 0.18em;
  }

  &__text {
    position: relative;
    z-index: 1;
    min-width: 0;
    padding: $spacing-4 $spacing-6;
    text-shadow: 0 1px 8px rgba(0, 0, 0, 0.9);
  }

  &__eyebrow {
    @include ui-label(0.66rem);
    letter-spacing: 0.2em;
    color: $color-accent;
  }

  &__title {
    font-family: $font-family-display;
    font-size: clamp(1.25rem, 3vw, 1.9rem);
    font-weight: $font-weight-semibold;
    line-height: 1.15;
    letter-spacing: 0.03em;
    color: #f6eddc;
    overflow-wrap: anywhere;
  }

  &__when {
    margin-top: 2px;
    color: $color-text;
    font-size: $font-size-sm;
  }
}

@media (max-width: $breakpoint-sm) {
  .draft-plate {
    aspect-ratio: 16 / 10;

    &--bare { aspect-ratio: auto; }

    &__text { padding: $spacing-3 $spacing-4; }
  }
}
</style>
