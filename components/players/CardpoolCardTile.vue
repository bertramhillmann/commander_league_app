<template>
  <li
    class="card-tile"
    :class="[
      highlight ? `card-tile--${highlight}` : '',
      {
        'card-tile--foil': entry.foil,
        'card-tile--stacked': stackDepth > 0,
        'card-tile--colored': Boolean(accentColor),
        'card-tile--selected': selected,
        'card-tile--slot': slotMark,
        'card-tile--slot-open': slotMark?.kind === 'combo-open',
        'card-tile--banned': slotMark?.kind === 'banned',
        'card-tile--blocked': blocked,
      },
    ]"
    :style="accentColor ? { '--deck-color': accentColor } : undefined"
    :data-card-key="entry.id"
    :title="title"
    :aria-selected="selected || undefined"
    :aria-disabled="blocked || undefined"
    @pointermove="onFoilMove"
    @pointerleave="onFoilLeave"
  >
    <!-- Copies: darker cards fanned out behind the face -->
    <span
      v-for="layer in stackLayers"
      :key="layer"
      class="card-tile__stack"
      :class="`card-tile__stack--${layer}`"
      :style="entry.imageUrl ? { '--stack-image': `url(${entry.imageUrl})` } : undefined"
      aria-hidden="true"
    />

    <div class="card-tile__face">
      <img
        v-if="entry.imageUrl"
        :src="entry.imageUrl"
        :alt="entry.name"
        loading="lazy"
        decoding="async"
        draggable="false"
        class="card-tile__img"
      />
      <div v-else class="card-tile__plate" :class="{ 'card-tile__plate--missing': entry.missing }">
        <span class="card-tile__name">{{ entry.name }}</span>
        <span v-if="entry.typeLine" class="card-tile__type">{{ entry.typeLine }}</span>
        <span v-else-if="entry.missing" class="card-tile__type">Not found on Scryfall</span>
      </div>
      <UIFoilSheen v-if="entry.foil && entry.imageUrl" tilted />

      <span v-if="label" class="card-tile__label">{{ label }}</span>
      <span v-if="selected" class="card-tile__check" aria-hidden="true">✓</span>
      <span v-if="wanted" class="card-tile__wanted" title="On your wantlist">★</span>
      <span v-if="slotMark" class="card-tile__slot" :class="{ 'card-tile__slot--top': !label }" :title="slotMark.title">{{ slotMark.label }}</span>
      <span v-if="trade" class="card-tile__trade" :class="{ 'card-tile__trade--low': slotMark }" :title="title">⇄ {{ trade }}</span>
      <span v-if="entry.setCode && !$slots.actions" class="card-tile__set">{{ entry.setCode.toUpperCase() }}</span>

      <span v-if="wantedBy.length" class="card-tile__wanted-by" :title="title">
        <span class="card-tile__wanted-by-label">★ Wanted by</span>
        <span class="card-tile__wanted-by-names">{{ wantedBy.join(', ') }}</span>
      </span>

      <span v-if="deckCards !== undefined" class="card-tile__deck-cards" :title="title">
        <strong>{{ deckCards }}</strong>
        <span>{{ deckCards === 1 ? 'card' : 'cards' }}</span>
      </span>

      <span v-if="dots.length" class="card-tile__dots">
        <span
          v-for="dot in dots"
          :key="dot.label"
          class="card-tile__dot"
          :class="{ 'card-tile__dot--maybe': dot.maybe }"
          :style="{ '--dot-color': dot.color }"
          :title="dot.maybe ? `${dot.label} (Maybeboard)` : dot.label"
        />
      </span>

      <div v-if="$slots.actions" class="card-tile__actions">
        <slot name="actions" />
      </div>
    </div>

    <span v-if="showQuantity && entry.unlimited" class="card-tile__qty" title="Basic land: as many as you need">∞</span>
    <span v-else-if="showQuantity && entry.quantity > 1" class="card-tile__qty">{{ entry.quantity }}x</span>
  </li>
</template>

<script setup lang="ts">
import type { CardpoolEntry, CardTileDot, CardTileHighlight, DeckSlotMark } from '~/utils/cardpool'

const props = withDefaults(defineProps<{
  entry: CardpoolEntry
  highlight?: CardTileHighlight
  /** Border colour for an in-deck card (the deck's colour when it is in just one deck). */
  accentColor?: string
  dots?: CardTileDot[]
  label?: string
  title?: string
  showQuantity?: boolean
  /** Chip for a card in an open trade. */
  trade?: string
  /** Picked (another player's cardpool: to request for trade). */
  selected?: boolean
  /** On the viewer's wantlist. */
  wanted?: boolean
  /** Players who have the card on their wantlist (own cardpool, "wanted by others" filter). */
  wantedBy?: string[]
  /** Game changer or combo piece of the deck on screen. */
  slotMark?: DeckSlotMark
  /** Greyed out: it cannot go into the deck (no slot left). */
  blocked?: boolean
  /** On a commander: how many cards of the cardpool could go into its deck. */
  deckCards?: number
}>(), {
  highlight: null,
  accentColor: undefined,
  dots: () => [],
  label: '',
  title: undefined,
  showQuantity: true,
  trade: '',
  selected: false,
  wanted: false,
  wantedBy: () => [],
  slotMark: undefined,
  blocked: false,
  deckCards: undefined,
})

// A foil card turns a little towards the mouse (the face, so the tile's layout stays put).
const foilTilt = useFoilTilt({ tilt: true, target: '.card-tile__face' })
const onFoilMove = (event: PointerEvent) => { if (props.entry.foil && !props.blocked) foilTilt.onPointerMove(event) }
const onFoilLeave = (event: PointerEvent) => { if (props.entry.foil) foilTilt.onPointerLeave(event) }

// Two layers at most: enough to read as a stack, the badge carries the number.
const stackDepth = computed(() => {
  if (!props.showQuantity) return 0
  if (props.entry.unlimited) return 2
  return Math.min(Math.max(props.entry.quantity - 1, 0), 2)
})
// Farthest layer first, so the nearer one paints over it.
const stackLayers = computed(() => Array.from({ length: stackDepth.value }, (_, index) => stackDepth.value - index))
</script>

<style lang="scss" scoped>
$maybe-color: #6fa8d6;
$faulty-color: #e0605a;
$slot-color: #c79bff;

.card-tile {
  --deck-color: #{$color-accent};

  position: relative;
  aspect-ratio: 63 / 88;
  transition: transform $transition-fast;

  &:hover {
    transform: translateY(-1px);
  }

  &:hover .card-tile__actions,
  &:focus-within .card-tile__actions {
    opacity: 1;
    transform: none;
  }
}

.card-tile__face {
  position: relative;
  z-index: 1;
  height: 100%;
  background: $color-bg-elevated;
  border-radius: $card-radius;
  overflow: hidden;
  outline: 2px solid transparent;
  outline-offset: 2px;
  box-shadow: 0 6px 14px -8px rgba(0, 0, 0, 0.9);
  transition: outline-color $transition-fast, box-shadow $transition-fast;

  // The tilt turns the face; it eases back when the mouse leaves.
  .card-tile--foil & {
    transition: outline-color $transition-fast, box-shadow $transition-fast, transform 200ms ease-out;
  }

  .card-tile--in-deck & {
    outline-color: color-mix(in srgb, var(--deck-color) 80%, transparent);
  }

  // All-players Cardpool: the owner's colour, quieter than a card in a deck.
  .card-tile--owner & {
    outline-color: color-mix(in srgb, var(--deck-color) 55%, transparent);
  }

  .card-tile--maybe &,
  .card-tile--reserved & {
    outline: 2px dashed rgba($maybe-color, 0.9);
  }

  // In one of the deck's game changer / combo slots; a combo missing its second card is dashed.
  .card-tile--slot & {
    outline: 2px solid $slot-color;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9), 0 0 20px rgba($slot-color, 0.45);
  }

  .card-tile--slot-open & {
    outline-style: dashed;
    box-shadow: 0 6px 14px -8px rgba(0, 0, 0, 0.9);
  }

  .card-tile--faulty & {
    outline: 2px solid rgba($faulty-color, 0.9);
  }

  // On the season's Commander ban list.
  .card-tile--banned & {
    outline: 2px solid $faulty-color;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9), 0 0 20px rgba($faulty-color, 0.4);
  }

  // Irregular: waits for an admin's confirmation.
  .card-tile--irregular & {
    outline: 2px dashed rgba($color-warning, 0.9);
  }

  // Picked for a trade request: a bright gilt edge and glow, over any other mark.
  .card-tile--selected & {
    outline: 3px solid $color-accent-light;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9), 0 0 22px rgba($color-accent, 0.55);
  }
}

.card-tile__check {
  position: absolute;
  top: 8%;
  right: 6%;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: $color-accent;
  color: $color-text-inverse;
  font-size: 0.9rem;
  font-weight: $font-weight-bold;
  box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.8), 0 4px 10px rgba(0, 0, 0, 0.7);
  pointer-events: none;
}

// On your wantlist: a gilt star in the corner (below the tick of a picked card).
.card-tile__wanted {
  position: absolute;
  top: 8%;
  right: 6%;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid rgba($color-accent-light, 0.8);
  border-radius: 50%;
  background: rgba(20, 15, 8, 0.92);
  color: $color-accent-light;
  font-size: 0.8rem;
  line-height: 1;
  box-shadow: 0 0 10px -2px rgba($color-accent, 0.6);
  pointer-events: none;

  .card-tile--selected & {
    top: calc(8% + 32px);
  }
}

.card-tile--blocked {
  .card-tile__face,
  .card-tile__stack {
    filter: grayscale(1) brightness(0.45);
  }

  &:hover {
    transform: none;
  }
}

.card-tile--faulty .card-tile__img {
  filter: saturate(0.5) brightness(0.75);
}

.card-tile__stack {
  position: absolute;
  inset: 0;
  border-radius: $card-radius;
  border: 1px solid rgba(0, 0, 0, 0.8);
  // Darkened with a black wash instead of filter: brightness(), which costs a
  // GPU pass per layer for every card on screen.
  background:
    linear-gradient(rgba(0, 0, 0, var(--stack-shade)), rgba(0, 0, 0, var(--stack-shade))),
    $color-bg-elevated var(--stack-image, none) center / cover no-repeat;
  box-shadow: 0 4px 10px -6px rgba(0, 0, 0, 0.9);

  &--1 {
    transform: translate(5px, -5px) rotate(2deg);
    --stack-shade: 0.5;
  }

  &--2 {
    transform: translate(10px, -9px) rotate(4deg);
    --stack-shade: 0.68;
  }
}

.card-tile--reserved .card-tile__img {
  filter: saturate(0.6) brightness(0.85);
}

.card-tile__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  user-select: none;
}

.card-tile__plate {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 4px;
  height: 100%;
  padding: $spacing-3;
}

.card-tile__plate--missing {
  border: 1px dashed rgba($faulty-color, 0.7);
  border-radius: inherit;

  .card-tile__type {
    color: $faulty-color;
  }
}

// Under the deck label (top left), clear of the copies badge (top right).
.card-tile__trade {
  position: absolute;
  top: 28px;
  left: 6px;
  max-width: calc(100% - 20px);
  padding: 1px 6px;
  border: 1px solid rgba($color-accent-light, 0.7);
  background: rgba(20, 15, 8, 0.92);
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: 0.66rem;
  font-weight: $font-weight-bold;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 0 10px -2px rgba($color-accent, 0.5);

  &--low {
    top: 50px;
  }
}

// What takes one of the deck's slots: under the deck label, or in its place.
.card-tile__slot {
  position: absolute;
  top: 28px;
  left: 6px;
  max-width: calc(100% - 20px);
  padding: 1px 6px;
  border: 1px solid rgba($slot-color, 0.7);
  background: rgba(22, 13, 34, 0.94);
  color: $slot-color;
  font-family: $font-family-ui;
  font-size: 0.66rem;
  font-weight: $font-weight-bold;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  &--top {
    top: 6px;
  }

  .card-tile--banned & {
    border-color: rgba($faulty-color, 0.8);
    background: rgba(34, 12, 12, 0.94);
    color: $faulty-color;
  }
}

// How many cards a commander's deck can choose from: a gilt band across the whole card,
// where the other marks are small dark chips. Above the deck dots and the set code.
.card-tile__deck-cards {
  // The text is sized by the card's width, as the cards can be made smaller and bigger.
  container-type: inline-size;
  position: absolute;
  bottom: 30px;
  left: 0;
  right: 0;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 0.3em;
  padding: 3px 0;
  border: solid rgba(3, 3, 3, 0.9);
  border-width: 2px 0;
  background: linear-gradient(90deg, $color-accent, $color-accent-light 50%, $color-accent);
  box-shadow: 0 0 16px rgba(0, 0, 0, 0.85);
  color: $color-text-inverse;
  font-family: $font-family-ui;
  line-height: 1.1;
  white-space: nowrap;

  strong {
    font-size: clamp(1.05rem, 17cqw, 2.4rem);
    font-weight: $font-weight-bold;
  }

  span {
    font-size: clamp(0.7rem, 9cqw, 1.2rem);
    font-weight: $font-weight-bold;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
}

// Who wants the card: a dark band across the middle, the names in gilt. Sized by the card's width.
.card-tile__wanted-by {
  container-type: inline-size;
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 5px 8px;
  transform: translateY(-50%);
  border: solid rgba($color-accent-light, 0.75);
  border-width: 1px 0;
  background: rgba(14, 10, 6, 0.9);
  box-shadow: 0 0 18px rgba(0, 0, 0, 0.85), 0 0 12px -4px rgba($color-accent, 0.6);
  font-family: $font-family-ui;
  line-height: 1.15;
  text-align: center;
  pointer-events: none;
}

.card-tile__wanted-by-label {
  color: $color-text-muted;
  font-size: clamp(0.55rem, 6.5cqw, 0.8rem);
  font-weight: $font-weight-bold;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.card-tile__wanted-by-names {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
  max-width: 100%;
  color: $color-accent-light;
  font-size: clamp(0.75rem, 10cqw, 1.3rem);
  font-weight: $font-weight-bold;
  overflow-wrap: anywhere;
}

.card-tile__name {
  font-family: $font-family-ui;
  font-weight: $font-weight-semibold;
  color: $color-text;
}

.card-tile__type {
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.card-tile__qty,
.card-tile__set,
.card-tile__label {
  position: absolute;
  padding: 1px 6px;
  background: rgba(3, 3, 3, 0.85);
  font-family: $font-family-ui;
  font-size: 0.7rem;
  font-weight: $font-weight-bold;
}

// Sits on the li, above the face and the stack.
.card-tile__qty {
  z-index: 2;
  top: -6px;
  right: -6px;
  padding: 2px 7px;
  border: 1px solid rgba($color-accent, 0.35);
  border-radius: $border-radius-full;
  background: #0d0b09;
  color: $color-text;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.6);
}

.card-tile__set {
  bottom: 6px;
  right: 6px;
  color: $color-text-muted;
  letter-spacing: 0.08em;
}

.card-tile__label {
  top: 6px;
  left: 6px;
  max-width: calc(100% - 20px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--deck-color);

  .card-tile--maybe &,
  .card-tile--reserved & {
    color: $maybe-color;
  }

  .card-tile--faulty & {
    color: $faulty-color;
  }

  .card-tile--irregular & {
    color: $color-warning;
  }
}

.card-tile__dots {
  position: absolute;
  left: 7px;
  bottom: 7px;
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  max-width: 60%;
  padding: 3px;
  border-radius: $border-radius-full;
  background: rgba(3, 3, 3, 0.7);
}

.card-tile__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--dot-color);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9);

  &--maybe {
    background: transparent;
    border: 2px solid var(--dot-color);
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9);
  }
}

.card-tile__actions {
  position: absolute;
  z-index: 1;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  gap: 4px;
  padding: 6px;
  background: linear-gradient(180deg, transparent, rgba(3, 3, 3, 0.92) 35%);
  opacity: 0;
  transform: translateY(4px);
  transition: opacity $transition-fast, transform $transition-fast;

  @media (hover: none) {
    opacity: 1;
    transform: none;
  }
}
</style>
