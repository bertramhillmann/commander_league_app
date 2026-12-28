<template>
  <!-- Giving away the last copy of a card a deck plays: ask first. Covers the positioned box it is in. -->
  <div class="trade-warning" role="alertdialog" aria-modal="true" aria-labelledby="trade-warning-title">
    <div class="trade-warning__panel">
      <p class="trade-warning__eyebrow">Before you confirm</p>
      <h3 id="trade-warning-title" class="trade-warning__title">Cards will leave your decks</h3>
      <p class="trade-warning__text">{{ intro }} The decks will be faulty until you replace them.</p>
      <ul class="trade-warning__list">
        <li v-for="card in cards" :key="card.name">
          <strong>{{ card.name }}</strong>
          <!-- The decks it leaves, by their commander's card. -->
          <ul class="trade-warning__decks" :aria-label="`Decks holding ${card.name}`">
            <li v-for="deck in impactDecks(card)" :key="deck.deck" class="trade-warning__deck" tabindex="0">
              <img
                v-if="commanderImage(deck.commander)"
                :src="commanderImage(deck.commander)!"
                :alt="deck.label"
                class="trade-warning__commander"
                draggable="false"
              />
              <span v-else class="trade-warning__commander trade-warning__commander--plate">{{ deck.commander }}</span>
              <span class="trade-warning__deck-name" role="tooltip">{{ deck.label }}</span>
            </li>
          </ul>
        </li>
      </ul>
      <div class="trade-warning__actions">
        <button type="button" class="trade-warning__button" :disabled="busy" @click="emit('keep')">Keep my cards</button>
        <button type="button" class="trade-warning__button trade-warning__button--primary" :disabled="busy" @click="emit('confirm')">
          {{ confirmLabel }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { splitCommanderNames, type DeckImpactCard, type ImpactDeck } from '~/utils/cardpool'

const props = defineProps<{
  /** The player's cards that would leave decks. */
  cards: DeckImpactCard[]
  /** When the cards go, e.g. "Once this trade completes, …". */
  intro: string
  confirmLabel: string
  busy?: boolean
}>()

const emit = defineEmits<{ keep: [], confirm: [] }>()

// Each deck is shown by its (first) commander's card.
const { preloadCommanderImages, getCachedCommanderImage } = useImageCache()

function impactDecks(card: DeckImpactCard): ImpactDeck[] {
  return card.deckInfo ?? card.decks.map((deck) => ({ deck, label: deck, commander: deck.replace(/\s*\(\d+\)$/, '') }))
}

function commanderCardName(commander: string) {
  return splitCommanderNames(commander)[0] ?? commander
}

function commanderImage(commander: string) {
  return getCachedCommanderImage(commander, 'art_crop') ?? getCachedCommanderImage(commanderCardName(commander), 'art_crop')
}

watch(() => props.cards, (cards) => {
  const names = cards.flatMap((card) => impactDecks(card).map((deck) => commanderCardName(deck.commander)))
  void preloadCommanderImages([...new Set(names)], ['art_crop'])
}, { immediate: true })
</script>

<style lang="scss" scoped>
$faulty-color: #e0605a;

.trade-warning {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: grid;
  place-items: center;
  padding: $spacing-6;
  background: rgba(3, 3, 3, 0.82);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
}

.trade-warning__panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  width: min(720px, 100%);
  max-height: 100%;
  overflow-y: auto;
  padding: $spacing-6;
  border: 1px solid rgba($faulty-color, 0.55);
  border-top: 3px solid $faulty-color;
  background: linear-gradient(180deg, #1a1210, #0b0908);
  box-shadow: 0 1.5rem 3rem rgba(0, 0, 0, 0.8);
}

.trade-warning__eyebrow {
  @include ui-label(0.66rem);
  letter-spacing: 0.24em;
  color: $faulty-color;
}

.trade-warning__title {
  margin-top: -$spacing-2;
  font-size: $font-size-xl;
  color: $color-text;
}

.trade-warning__text {
  font-size: $font-size-sm;
  color: $color-text-muted;
}

.trade-warning__list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: $spacing-2;
  list-style: none;

  > li {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: $spacing-2 $spacing-3;
    border-left: 2px solid $faulty-color;
    background: rgba(255, 255, 255, 0.03);
  }

  strong {
    color: $color-text;
    font-family: $font-family-ui;
  }
}

.trade-warning__decks {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
  margin-top: $spacing-2;
  list-style: none;
}

.trade-warning__deck {
  position: relative;
  width: 64px;
  outline: none;

  &:hover,
  &:focus-visible {
    z-index: 1;

    .trade-warning__commander {
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9), 0 0 0 2px $faulty-color, 0 8px 18px -8px rgba(0, 0, 0, 0.95);
    }

    .trade-warning__deck-name {
      opacity: 1;
      transform: translate(-50%, 0);
    }
  }
}

.trade-warning__commander {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: 3px;
  object-fit: cover;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9), 0 0 0 2px rgba($faulty-color, 0.55), 0 8px 18px -8px rgba(0, 0, 0, 0.95);
  transition: box-shadow 0.15s ease;

  &--plate {
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    padding: 4px;
    background: $color-bg-elevated;
    color: $color-text;
    font-size: 0.55rem;
    line-height: 1.15;
    text-align: center;
  }
}

// Deck name: only shown on hover / keyboard focus.
.trade-warning__deck-name {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  max-width: 220px;
  overflow: hidden;
  padding: 3px 8px;
  border: 1px solid rgba($faulty-color, 0.55);
  background: #0b0908;
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.7);
  color: $color-text;
  font-size: $font-size-xs;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transform: translate(-50%, 4px);
  transition: opacity 0.12s ease, transform 0.12s ease;
}

.trade-warning__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: $spacing-2;
}

.trade-warning__button {
  padding: 9px 18px;
  border: 1px solid rgba($border-color, 0.8);
  background: rgba($color-bg-elevated, 0.7);
  color: $color-text-muted;
  font: inherit;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast;

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: rgba($color-accent, 0.4);
    color: $color-text;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &--primary {
    padding: 11px 22px;
    @include button-major;
  }
}
</style>
