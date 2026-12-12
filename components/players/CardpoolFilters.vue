<template>
  <div class="filters" :class="{ 'filters--disabled': disabled, 'filters--compact': compact }">
    <!-- Same astrolabe as the ornate page headings, faint behind the frame -->
    <svg class="filters__sigil" viewBox="0 0 400 160" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" stroke-width="1">
        <path d="M70 160 A130 130 0 0 1 330 160" />
        <path d="M100 160 A100 100 0 0 1 300 160" opacity="0.7" />
        <path d="M150 160 A50 50 0 0 1 250 160" opacity="0.45" />
        <path d="M200 8 L200 70" />
        <path d="M118 18 L178 66" opacity="0.8" />
        <path d="M282 18 L222 66" opacity="0.8" />
        <path d="M60 40 L150 82" opacity="0.4" />
        <path d="M340 40 L250 82" opacity="0.4" />
        <path d="M112 12 L124 24 M124 12 L112 24" />
        <path d="M276 12 L288 24 M288 12 L276 24" />
      </g>
      <path d="M200 30 L208 40 L200 50 L192 40 Z" fill="currentColor" opacity="0.85" />
    </svg>
    <span class="filters__corner filters__corner--tl" aria-hidden="true" />
    <span class="filters__corner filters__corner--tr" aria-hidden="true" />
    <span class="filters__corner filters__corner--bl" aria-hidden="true" />
    <span class="filters__corner filters__corner--br" aria-hidden="true" />

    <div class="filters__row">
      <label class="filters__search">
        <span class="visually-hidden">Search cards</span>
        <svg viewBox="0 0 20 20" aria-hidden="true" class="filters__search-icon">
          <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6" />
          <path d="M13 13 L18 18" stroke="currentColor" stroke-width="1.6" />
        </svg>
        <input
          :value="query"
          type="search"
          class="filters__input"
          placeholder="Search name, type or set…"
          :disabled="disabled"
          @input="emit('update:query', ($event.target as HTMLInputElement).value)"
        />
      </label>

      <label v-if="showSort" class="filters__sort">
        <span class="filters__legend">Order by</span>
        <select
          :value="sortKey"
          class="filters__select"
          :disabled="disabled"
          @change="emit('update:sortKey', ($event.target as HTMLSelectElement).value as CardpoolSortKey)"
        >
          <option value="color">Colour, then mana value</option>
          <option value="name">Name</option>
          <option value="rarity">Rarity</option>
          <option value="manaValue">Mana value</option>
          <option value="quantity">Copies</option>
          <option value="set">Set</option>
          <option value="recent">Recently added</option>
        </select>
      </label>

      <button
        type="button"
        class="filters__clear"
        :class="{ 'filters__clear--visible': activeCount > 0 }"
        :disabled="activeCount === 0"
        @click="clearAll"
      >
        Clear filters<template v-if="activeCount"> ({{ activeCount }})</template>
      </button>

      <div v-if="$slots.actions" class="filters__actions">
        <slot name="actions" />
      </div>
    </div>

    <div class="filters__groups">
      <fieldset class="filters__group" :class="{ 'filters__group--narrowed': colors.size > 0 }">
        <legend class="filters__legend">Colour</legend>
        <div class="filters__symbols">
          <button
            v-for="option in colorOptions"
            :key="option.key"
            type="button"
            class="filters__symbol"
            :class="{ 'filters__symbol--active': colors.has(option.key) }"
            :title="option.label"
            :aria-label="option.label"
            :aria-pressed="colors.has(option.key)"
            :disabled="disabled"
            @click="toggle('colors', option.key)"
          >
            <span v-if="option.key === 'M'" class="filters__multicolor" />
            <img v-else :src="manaSymbolUrl(option.key)" alt="" class="filters__symbol-img" draggable="false" />
          </button>
        </div>
      </fieldset>

      <fieldset class="filters__group" :class="{ 'filters__group--narrowed': manaValues.size > 0 }">
        <legend class="filters__legend">Mana value</legend>
        <div class="filters__symbols">
          <button
            v-for="value in MANA_VALUE_FILTERS"
            :key="value"
            type="button"
            class="filters__symbol filters__symbol--cost"
            :class="{ 'filters__symbol--active': manaValues.has(value) }"
            :title="value === MANA_VALUE_FILTER_MAX ? 'Mana value 6 or more' : `Mana value ${value}`"
            :aria-label="value === MANA_VALUE_FILTER_MAX ? 'Mana value 6 or more' : `Mana value ${value}`"
            :aria-pressed="manaValues.has(value)"
            :disabled="disabled"
            @click="toggle('manaValues', value)"
          >
            <img :src="manaSymbolUrl(String(value))" alt="" class="filters__symbol-img" draggable="false" />
            <span v-if="value === MANA_VALUE_FILTER_MAX" class="filters__plus" aria-hidden="true">+</span>
          </button>
        </div>
      </fieldset>

      <fieldset class="filters__group">
        <legend class="filters__legend">Type</legend>
        <div class="filters__symbols">
          <button
            type="button"
            class="filters__pill"
            :class="{ 'filters__pill--active': landsOnly }"
            title="Show only lands"
            :aria-pressed="landsOnly"
            :disabled="disabled"
            @click="emit('update:landsOnly', !landsOnly)"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" class="filters__pill-icon">
              <path d="M2 16 L7.5 7 L10.5 11.5 L13 8 L18 16 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
            </svg>
            Lands
          </button>
        </div>
      </fieldset>

      <fieldset class="filters__group" :class="{ 'filters__group--narrowed': rarity !== 'all' }">
        <legend class="filters__legend">
          Rarity<span v-if="rarity !== 'all'" class="filters__legend-value"> · {{ rarityLabel(rarity) }}</span>
        </legend>
        <div class="filters__symbols">
          <button
            v-for="option in rarityOptions"
            :key="option.key"
            type="button"
            class="filters__gem"
            :class="[`filters__gem--${option.key}`, { 'filters__symbol--active': rarity === option.key }]"
            :title="option.label"
            :aria-label="option.label"
            :aria-pressed="rarity === option.key"
            :disabled="disabled"
            @click="emit('update:rarity', rarity === option.key ? 'all' : option.key)"
          >
            <span class="filters__gem-stone" />
          </button>
        </div>
      </fieldset>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  MANA_VALUE_FILTER_MAX,
  MANA_VALUE_FILTERS,
  type CardpoolColorFilter,
  type CardpoolRarity,
  type CardpoolSortKey,
} from '~/utils/cardpool'

const props = withDefaults(defineProps<{
  query: string
  colors: Set<CardpoolColorFilter>
  manaValues: Set<number>
  rarity: CardpoolRarity | 'all'
  sortKey: CardpoolSortKey
  landsOnly?: boolean
  showSort?: boolean
  disabled?: boolean
  /** Pinned under the top menu: tighter spacing. */
  compact?: boolean
}>(), {
  landsOnly: false,
  showSort: true,
  disabled: false,
  compact: false,
})

const emit = defineEmits<{
  'update:query': [value: string]
  'update:colors': [value: Set<CardpoolColorFilter>]
  'update:manaValues': [value: Set<number>]
  'update:rarity': [value: CardpoolRarity | 'all']
  'update:sortKey': [value: CardpoolSortKey]
  'update:landsOnly': [value: boolean]
}>()

const colorOptions: Array<{ key: CardpoolColorFilter, label: string }> = [
  { key: 'W', label: 'White' },
  { key: 'U', label: 'Blue' },
  { key: 'B', label: 'Black' },
  { key: 'R', label: 'Red' },
  { key: 'G', label: 'Green' },
  { key: 'C', label: 'Colourless' },
  { key: 'M', label: 'Multicolour' },
]

const rarityOptions: Array<{ key: CardpoolRarity, label: string }> = [
  { key: 'common', label: 'Common' },
  { key: 'uncommon', label: 'Uncommon' },
  { key: 'rare', label: 'Rare' },
  { key: 'mythic', label: 'Mythic' },
  { key: 'special', label: 'Special' },
]

const activeCount = computed(() =>
  props.colors.size + props.manaValues.size + (props.rarity === 'all' ? 0 : 1) + (props.query.trim() ? 1 : 0)
    + (props.landsOnly ? 1 : 0),
)

/** Scryfall's mana symbol artwork (W, U, B, R, G, C, 0–6 …). */
function manaSymbolUrl(symbol: string) {
  return `https://svgs.scryfall.io/card-symbols/${symbol}.svg`
}

function rarityLabel(key: CardpoolRarity | 'all') {
  return rarityOptions.find((option) => option.key === key)?.label ?? ''
}

function toggle(kind: 'colors', value: CardpoolColorFilter): void
function toggle(kind: 'manaValues', value: number): void
function toggle(kind: 'colors' | 'manaValues', value: CardpoolColorFilter | number) {
  if (kind === 'colors') {
    const next = new Set(props.colors)
    if (!next.delete(value as CardpoolColorFilter)) next.add(value as CardpoolColorFilter)
    emit('update:colors', next)
  } else {
    const next = new Set(props.manaValues)
    if (!next.delete(value as number)) next.add(value as number)
    emit('update:manaValues', next)
  }
}

function clearAll() {
  emit('update:query', '')
  emit('update:colors', new Set())
  emit('update:manaValues', new Set())
  emit('update:rarity', 'all')
  emit('update:landsOnly', false)
}
</script>

<style lang="scss" scoped>
$gilt: $color-accent;
$frame-bg: #0b0908;

.filters {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  padding: $spacing-4 $spacing-6 $spacing-4;
  border: 1px solid rgba($gilt, 0.22);
  background:
    radial-gradient(70% 120% at 50% 0%, rgba($gilt, 0.07), transparent 65%),
    linear-gradient(180deg, #0f0d0b, $frame-bg);
  box-shadow:
    inset 0 0 0 3px $frame-bg,
    inset 0 0 0 4px rgba($gilt, 0.1),
    0 12px 28px -18px rgba(0, 0, 0, 0.9);
  isolation: isolate;
  transition: padding $transition-fast, gap $transition-fast;

  &--disabled {
    opacity: 0.55;
  }

  &--compact {
    gap: $spacing-2;
    padding: $spacing-2 $spacing-4;
    background: linear-gradient(180deg, rgba(15, 13, 11, 0.98), rgba(11, 9, 8, 0.98));
    box-shadow:
      inset 0 0 0 3px $frame-bg,
      inset 0 0 0 4px rgba($gilt, 0.1),
      0 14px 28px -12px rgba(0, 0, 0, 0.95);

    .filters__sigil {
      display: none;
    }

    .filters__groups {
      padding-top: $spacing-2;
    }

    .filters__group {
      gap: 4px;
    }
  }

  &__sigil {
    position: absolute;
    top: 2px;
    left: 50%;
    z-index: -1;
    width: min(420px, 70%);
    transform: translateX(-50%);
    color: rgba($gilt, 0.09);
    pointer-events: none;
  }

  // Gilt corner pieces: an L with a small diamond at its knee.
  &__corner {
    position: absolute;
    width: 18px;
    height: 18px;
    border-color: rgba($gilt, 0.6);
    border-style: solid;
    border-width: 0;
    pointer-events: none;

    &::after {
      content: '';
      position: absolute;
      width: 5px;
      height: 5px;
      background: $gilt;
      transform: rotate(45deg);
    }

    &--tl { top: -1px; left: -1px; border-top-width: 1px; border-left-width: 1px; &::after { top: -3px; left: -3px; } }
    &--tr { top: -1px; right: -1px; border-top-width: 1px; border-right-width: 1px; &::after { top: -3px; right: -3px; } }
    &--bl { bottom: -1px; left: -1px; border-bottom-width: 1px; border-left-width: 1px; &::after { bottom: -3px; left: -3px; } }
    &--br { bottom: -1px; right: -1px; border-bottom-width: 1px; border-right-width: 1px; &::after { bottom: -3px; right: -3px; } }
  }

  // ── Search row ─────────────────────────────────────────────────────────────

  &__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-3;
  }

  &__search {
    position: relative;
    flex: 1 1 18rem;
    display: flex;
    align-items: center;
  }

  &__search-icon {
    position: absolute;
    left: 12px;
    width: 16px;
    height: 16px;
    color: rgba($gilt, 0.7);
    pointer-events: none;
  }

  &__input,
  &__select {
    width: 100%;
    padding: 9px 12px;
    border: 1px solid rgba($gilt, 0.3);
    background: rgba(3, 3, 3, 0.85);
    color: $color-text;
    font: inherit;
    font-size: $font-size-sm;
    transition: border-color $transition-fast, box-shadow $transition-fast;

    &:focus {
      outline: none;
      border-color: $gilt;
      box-shadow: 0 0 0 3px rgba($gilt, 0.12);
    }
  }

  &__input {
    padding-left: 38px;
  }

  &__sort {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
  }

  &__select {
    width: auto;
    min-width: 9.5rem;
    cursor: pointer;
  }

  &__clear {
    padding: 8px 12px;
    border: 1px solid transparent;
    background: transparent;
    color: $color-text-muted;
    @include ui-label(0.64rem);
    letter-spacing: 0.14em;
    cursor: pointer;
    visibility: hidden;

    &--visible {
      visibility: visible;
    }

    &:hover:not(:disabled) {
      border-color: rgba($gilt, 0.4);
      color: $gilt;
    }
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-2;
    margin-left: auto;
  }

  // ── Filter groups ──────────────────────────────────────────────────────────

  &__groups {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: $spacing-3 0;
    padding-top: $spacing-4;
    border-top: 1px solid rgba($gilt, 0.14);
  }

  &__group {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
    margin: 0;
    padding: 0 $spacing-6;
    border: 0;
    min-inline-size: 0;

    &:first-child {
      padding-left: 0;
    }

    // Divider with a small diamond between groups.
    & + &::before {
      content: '';
      position: absolute;
      left: 0;
      top: 6px;
      bottom: 4px;
      width: 1px;
      background: linear-gradient(180deg, transparent, rgba($gilt, 0.3) 30%, rgba($gilt, 0.3) 70%, transparent);
    }

    & + &::after {
      content: '';
      position: absolute;
      left: -3px;
      top: 50%;
      width: 7px;
      height: 7px;
      background: $frame-bg;
      border: 1px solid rgba($gilt, 0.55);
      transform: translateY(-50%) rotate(45deg);
    }
  }

  &__legend {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    @include ui-label(0.64rem);
    letter-spacing: 0.22em;
    color: $color-text-muted;

    &::before {
      content: '';
      width: 5px;
      height: 5px;
      background: rgba($gilt, 0.7);
      transform: rotate(45deg);
    }
  }

  &__sort &__legend::before {
    display: none;
  }

  &__legend-value {
    color: $gilt;
  }

  &__symbols {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  // ── Symbol buttons (mana symbols, gems) ────────────────────────────────────

  &__symbol,
  &__gem {
    position: relative;
    display: inline-grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
    transition: transform $transition-fast, filter $transition-fast, opacity $transition-fast, box-shadow $transition-fast;

    &:hover:not(:disabled) {
      transform: translateY(-2px);
    }

    &:focus-visible {
      outline: 2px solid $gilt;
      outline-offset: 3px;
    }

    &:disabled {
      cursor: not-allowed;
    }
  }

  // Mana values are the main sorting lens of a deck: a touch larger.
  &__symbol--cost {
    width: 36px;
    height: 36px;
  }

  &__symbol-img {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.8);
    user-select: none;
  }

  // Five-colour disc for "multicolour", drawn like a mana symbol.
  &__multicolor {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    background: conic-gradient(#f8f4d8 0 72deg, #6fb3e8 72deg 144deg, #a69f9d 144deg 216deg, #ec7b5a 216deg 288deg, #6bb07a 288deg 360deg);
    box-shadow: inset 0 0 0 2px rgba(0, 0, 0, 0.35), 0 2px 6px rgba(0, 0, 0, 0.8);
  }

  &__plus {
    position: absolute;
    right: -5px;
    top: -5px;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #1a1512;
    border: 1px solid rgba($gilt, 0.7);
    color: $gilt;
    font-family: $font-family-ui;
    font-size: 0.7rem;
    font-weight: $font-weight-bold;
    line-height: 1;
  }

  &__symbol--active,
  &__gem.filters__symbol--active {
    transform: translateY(-2px);
    box-shadow:
      0 0 0 2px $frame-bg,
      0 0 0 3.5px $gilt,
      0 0 16px 2px rgba($gilt, 0.45);
  }

  // ── Text toggles (Lands) ───────────────────────────────────────────────────

  &__pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 12px;
    border: 1px solid rgba($gilt, 0.3);
    background: rgba(3, 3, 3, 0.85);
    color: $color-text-muted;
    @include ui-label(0.64rem);
    letter-spacing: 0.14em;
    cursor: pointer;
    transition: border-color $transition-fast, color $transition-fast, box-shadow $transition-fast;

    &:hover:not(:disabled) {
      border-color: $gilt;
      color: $color-text;
    }

    &--active {
      border-color: $gilt;
      color: $gilt;
      box-shadow: 0 0 0 1px $gilt, 0 0 14px rgba($gilt, 0.35);
    }

    &:disabled {
      cursor: not-allowed;
    }
  }

  &__pill-icon {
    width: 16px;
    height: 16px;
  }

  // ── Rarity gems ────────────────────────────────────────────────────────────

  &__gem {
    border-radius: 0;

    &.filters__symbol--active {
      border-radius: 50%;
    }
  }

  &__gem-stone {
    width: 20px;
    height: 20px;
    transform: rotate(45deg);
    background: linear-gradient(135deg, var(--gem-light), var(--gem) 55%, var(--gem-dark));
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.9), 0 2px 6px rgba(0, 0, 0, 0.8);
  }

  &__gem--common { --gem-light: #6b6b6b; --gem: #2a2a2a; --gem-dark: #0d0d0d; }
  &__gem--uncommon { --gem-light: #e8f0f4; --gem: #a5b4bc; --gem-dark: #5d6b72; }
  &__gem--rare { --gem-light: #fbe7a6; --gem: #d4aa4f; --gem-dark: #7f5f1e; }
  &__gem--mythic { --gem-light: #ffc08a; --gem: #e8602c; --gem-dark: #8c2a10; }
  &__gem--special { --gem-light: #e1c8ff; --gem: #9b6bd6; --gem-dark: #4f2c7d; }
}

// Once a group narrows the list, its unchosen symbols recede.
.filters__group--narrowed .filters__symbol:not(.filters__symbol--active),
.filters__group--narrowed .filters__gem:not(.filters__symbol--active) {
  opacity: 0.38;
  filter: grayscale(0.7);

  &:hover:not(:disabled) {
    opacity: 0.8;
    filter: none;
  }
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

@media (max-width: $breakpoint-md) {
  .filters {
    padding: $spacing-3;
  }

  .filters__group {
    padding: 0 $spacing-4;
  }

  .filters__groups {
    gap: $spacing-4 0;
  }
}
</style>
