<template>
  <aside class="deck-list" :aria-label="owner ? 'Commander decks' : 'Cardpool and wantlist'">
    <button v-if="owner" type="button" class="deck-list__new" @click="emit('new-deck')">
      <span aria-hidden="true" class="deck-list__new-plus">+</span>
      New deck
    </button>

    <button
      type="button"
      class="deck-list__total"
      :class="{ 'deck-list__total--active': selectedKey === null && !wantlistActive }"
      :aria-pressed="selectedKey === null && !wantlistActive"
      @click="emit('select', null)"
    >
      <svg viewBox="0 0 32 32" aria-hidden="true" class="deck-list__total-icon">
        <path d="M11 9 H26 V28 H11 Z M7 5 H22 V9 M7 5 V24 H11 M15 15 L18.5 19 L15 23 L11.5 19 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
      </svg>
      <span class="deck-list__body">
        <span class="deck-list__name">Total cardpool</span>
        <span class="deck-list__meta">{{ totalCards }} cards</span>
      </span>
    </button>

    <!-- Own: the cards you want. Someone else's: the cards on theirs you could offer. -->
    <button
      type="button"
      class="deck-list__item deck-list__item--wantlist"
      :class="{ 'deck-list__item--active': wantlistActive }"
      :aria-pressed="wantlistActive"
      @click="emit('wantlist')"
    >
      <svg viewBox="0 0 32 32" aria-hidden="true" class="deck-list__wantlist-icon">
        <path d="M16 4 L19.4 12.4 L28.4 13.1 L21.5 18.9 L23.7 27.6 L16 22.8 L8.3 27.6 L10.5 18.9 L3.6 13.1 L12.6 12.4 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
      </svg>
      <span class="deck-list__body">
        <span class="deck-list__name">Wantlist</span>
        <span class="deck-list__meta">
          <template v-if="wantlistCount === null">…</template>
          <template v-else-if="owner">{{ wantlistCount }} {{ wantlistCount === 1 ? 'card' : 'cards' }} wanted</template>
          <template v-else>{{ wantlistCount }} {{ wantlistCount === 1 ? 'card' : 'cards' }} you could offer</template>
        </span>
      </span>
    </button>

    <template v-for="section in owner ? sections : []" :key="section.label">
      <p v-if="section.decks.length || section.label === 'Decks'" class="deck-list__heading">{{ section.label }}</p>
      <p v-if="section.label === 'Decks' && section.decks.length === 0" class="deck-list__empty">No decks yet.</p>
      <button
        v-for="deck in section.decks"
        :key="deck.commanderNameKey"
        type="button"
        class="deck-list__item"
        :class="{
          'deck-list__item--active': selectedKey === deck.commanderNameKey,
          'deck-list__item--retired': deck.retired,
          'deck-list__item--holds': highlighted?.get(deck.commanderNameKey) === 'deck',
          'deck-list__item--maybe': highlighted?.get(deck.commanderNameKey) === 'maybe',
        }"
        :style="{ '--deck-color': colors.get(deck.commanderNameKey) }"
        :aria-pressed="selectedKey === deck.commanderNameKey"
        title="Right-click to edit, rename, copy or delete"
        @click="emit('select', deck.commanderNameKey)"
        @contextmenu.prevent="emit('menu', deck.commanderNameKey, $event.clientX, $event.clientY)"
      >
        <img
          v-if="artUrl(deck)"
          :src="artUrl(deck)!"
          alt=""
          loading="lazy"
          decoding="async"
          class="deck-list__art"
        />
        <span class="deck-list__body">
          <span class="deck-list__name">{{ deckDisplayName(deck) }}</span>
          <span v-if="deck.name" class="deck-list__commander">{{ deckCommanderName(deck) }}</span>
          <span class="deck-list__meta">
            <span class="deck-list__dot" aria-hidden="true" />
            {{ validations.get(deck.commanderNameKey)?.mainCount ?? 0 }} / {{ validations.get(deck.commanderNameKey)?.mainSize ?? COMMANDER_DECK_SIZE }}<template v-if="maybeCount(deck)"> · {{ maybeCount(deck) }} maybe</template>
            <span
              v-if="isFaulty(deck)"
              class="deck-list__faulty"
              :title="validations.get(deck.commanderNameKey)?.issues.join('\n')"
            >· Faulty</span>
            <span v-if="savingState[deck.commanderNameKey] === 'error'" class="deck-list__error">· not saved</span>
          </span>
        </span>
      </button>
    </template>
  </aside>
</template>

<script setup lang="ts">
import { COMMANDER_DECK_SIZE, deckCommanderName, deckDisplayName, MAYBEBOARD_GROUP, splitCommanderNames, type CardpoolDeck, type DeckValidation } from '~/utils/cardpool'

const props = withDefaults(defineProps<{
  decks: CardpoolDeck[]
  /** Deck colour by commanderNameKey. */
  colors: Map<string, string>
  validations: Map<string, DeckValidation>
  selectedKey: string | null
  totalCards: number
  savingState: Record<string, 'saving' | 'saved' | 'error' | undefined>
  /** Decks holding the card under the cursor: in the deck, or only on its Maybeboard. */
  highlighted?: ReadonlyMap<string, 'deck' | 'maybe'>
  /** Your own cardpool: decks and New deck. Someone else's: the total and their wantlist only. */
  owner?: boolean
  wantlistActive?: boolean
  /** Cards on the wantlist (someone else's: those you own); null while loading. */
  wantlistCount?: number | null
}>(), {
  highlighted: undefined,
  owner: true,
  wantlistActive: false,
  wantlistCount: null,
})

const emit = defineEmits<{
  select: [commanderNameKey: string | null]
  wantlist: []
  'new-deck': []
  /** Right click on a deck: its key and the cursor position. */
  menu: [commanderNameKey: string, x: number, y: number]
}>()

const { preloadCommanderImages, getCachedCommanderImage } = useImageCache()

/**
 * The card whose art a deck row shows. Copies ("Atraxa (2)") and partner decks
 * ("A & B") name their commander explicitly; the art is the (first) commander's.
 */
function artName(deck: CardpoolDeck) {
  return deck.commander ? splitCommanderNames(deck.commander)[0] ?? deck.commanderName : deck.commanderName
}

const sections = computed(() => [
  { label: 'Decks', decks: props.decks.filter((deck) => !deck.retired) },
  { label: 'Retired', decks: props.decks.filter((deck) => deck.retired) },
])

watch(
  () => props.decks.map(artName),
  (names) => {
    if (import.meta.client && names.length) void preloadCommanderImages([...new Set(names)], ['art_crop'])
  },
  { immediate: true },
)

function artUrl(deck: CardpoolDeck) {
  return getCachedCommanderImage(artName(deck), 'art_crop')
}

function maybeCount(deck: CardpoolDeck) {
  return deck.cards.filter((card) => card.group === MAYBEBOARD_GROUP).length
}

/** A deck nobody has started building is not flagged, only one with cards in it. */
function isFaulty(deck: CardpoolDeck) {
  return deck.cards.length > 0 && !props.validations.get(deck.commanderNameKey)?.valid
}
</script>

<style lang="scss" scoped>
.deck-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: $spacing-3;
  background: #070606;
  border: 1px solid $border-color;

  &__new {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: $spacing-2;
    margin-bottom: $spacing-2;
    padding: 11px $spacing-3;
    @include button-major(0.72rem, 0.16em);
  }

  &__new-plus {
    font-size: 1rem;
    line-height: 1;
  }

  &__heading {
    margin: $spacing-3 0 0;
    @include ui-label(0.62rem);
    letter-spacing: 0.22em;
    color: $color-text-muted;
  }

  &__empty {
    padding: $spacing-2;
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  // ── Shared row frame ───────────────────────────────────────────────────────

  &__total,
  &__item {
    position: relative;
    display: flex;
    align-items: center;
    gap: $spacing-3;
    width: 100%;
    min-height: 64px;
    padding: $spacing-2 $spacing-3;
    border: 1px solid $border-color;
    background: #0a0908;
    color: $color-text;
    font: inherit;
    text-align: left;
    cursor: pointer;
    overflow: hidden;
    isolation: isolate;
    transition: border-color $transition-fast, box-shadow $transition-fast;
  }

  // Gold plate, like the other lesser actions (button-minor).
  &__total {
    @include button-minor(0.7rem);
    text-transform: none;
    letter-spacing: normal;

    .deck-list__name {
      @include ui-label(0.72rem);
      text-shadow: none;
    }

    .deck-list__meta {
      color: rgba($color-text-inverse, 0.72);
      text-shadow: none;
    }

    // Selected: a gilt ring around the plate.
    &--active {
      outline: 1px solid $color-accent-light;
      outline-offset: 3px;
    }
  }

  &__wantlist-icon {
    flex: none;
    width: 30px;
    height: 30px;
    color: $color-accent;
  }

  &__total-icon {
    flex: none;
    width: 30px;
    height: 30px;
    color: $color-text-inverse;
  }

  // ── Deck rows: commander art fading in from the right, deck colour edge ───

  &__item {
    --deck-color: #{$color-accent};
    border-left: 3px solid var(--deck-color);

    // Darkens the art towards the text on the left.
    &::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      background: linear-gradient(90deg, rgba(5, 4, 4, 0.96) 0%, rgba(5, 4, 4, 0.82) 45%, rgba(5, 4, 4, 0.25) 100%);
      pointer-events: none;
    }

    &:hover {
      border-color: color-mix(in srgb, var(--deck-color) 55%, transparent);
      border-left-color: var(--deck-color);

      .deck-list__art {
        opacity: 0.45;
      }
    }

    &--active {
      border-color: color-mix(in srgb, var(--deck-color) 55%, transparent);
      border-left-color: var(--deck-color);

      .deck-list__art {
        opacity: 0.55;
      }

      .deck-list__name {
        color: #fff;
      }
    }

    // The card under the cursor is in this deck.
    &--holds {
      border-color: var(--deck-color);
      box-shadow:
        0 0 0 1px var(--deck-color),
        0 0 18px color-mix(in srgb, var(--deck-color) 45%, transparent),
        inset 0 0 24px color-mix(in srgb, var(--deck-color) 18%, transparent);

      .deck-list__art {
        opacity: 0.6;
      }

      .deck-list__name {
        color: #fff;
      }
    }

    // ... only on its Maybeboard: a dashed outline, quieter.
    &--maybe {
      border-style: dashed;
      border-color: color-mix(in srgb, var(--deck-color) 70%, transparent);
      border-left-style: solid;
      border-left-color: var(--deck-color);
      box-shadow: 0 0 10px color-mix(in srgb, var(--deck-color) 22%, transparent);
    }

    &--retired {
      .deck-list__art {
        filter: grayscale(1) brightness(0.6);
      }

      .deck-list__name {
        color: $color-text-muted;
      }
    }
  }

  &__art {
    position: absolute;
    top: 0;
    right: 0;
    z-index: -2;
    width: 75%;
    height: 100%;
    object-fit: cover;
    object-position: center 25%;
    opacity: 0.32;
    filter: saturate(0.7);
    mask-image: linear-gradient(90deg, transparent 0%, #000 55%);
    transition: opacity $transition-base;
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  &__name {
    font-family: $font-family-ui;
    font-size: $font-size-sm;
    font-weight: $font-weight-semibold;
    line-height: 1.2;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
  }

  &__commander {
    font-size: $font-size-xs;
    color: $color-text-muted;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
  }

  &__meta {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: $font-size-xs;
    color: $color-text-muted;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
  }

  &__dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--deck-color);

  }

  &__error,
  &__faulty {
    color: #e0605a;
  }
}
</style>
