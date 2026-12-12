<template>
  <!-- Text list in columns, like Moxfield: the hovered card shows large on the left. -->
  <div class="card-list">
    <aside class="card-list__preview" aria-hidden="true">
      <div class="card-list__preview-inner">
        <img
          v-if="previewEntry?.imageUrl"
          :key="previewEntry.imageUrl"
          :src="previewEntry.imageUrl"
          :alt="previewEntry.name"
          class="card-list__preview-img"
          draggable="false"
        />
        <div v-else class="card-list__preview-plate">
          <span>{{ previewEntry?.name ?? 'Hover a card' }}</span>
          <small v-if="previewEntry?.typeLine">{{ previewEntry.typeLine }}</small>
        </div>
        <p v-if="previewEntry" class="card-list__preview-meta">
          <span>{{ previewEntry.setName ?? previewEntry.setCode?.toUpperCase() ?? '' }}</span>
          <span v-if="previewEntry.printing?.collectorNumber">#{{ previewEntry.printing.collectorNumber }}</span>
        </p>
      </div>
    </aside>

    <div class="card-list__columns">
      <section v-for="group in visibleGroups" :key="group.name" class="card-list__group">
        <h3 class="card-list__group-title">
          {{ group.name }}
          <span class="card-list__group-count">({{ groupCount(group) }})</span>
        </h3>
        <ul class="card-list__rows">
          <li
            v-for="row in group.rows"
            :key="row.entry.id"
            class="card-list__row"
            :class="[
              row.decor?.highlight ? `card-list__row--${row.decor.highlight}` : '',
              { 'card-list__row--missing': row.entry.missing },
            ]"
            :style="row.decor?.accentColor ? { '--deck-color': row.decor.accentColor } : undefined"
            :data-card-key="row.entry.id"
            :title="row.decor?.title ?? row.entry.name"
          >
            <span class="card-list__qty">{{ quantityLabel(row) }}</span>
            <span class="card-list__name">
              {{ row.entry.name }}
              <span v-if="row.decor?.label" class="card-list__flag">{{ row.decor.label }}</span>
              <span v-if="row.decor?.trade" class="card-list__flag card-list__flag--trade">⇄ {{ row.decor.trade }}</span>
            </span>
            <span v-if="row.decor?.dots?.length" class="card-list__dots">
              <span
                v-for="dot in row.decor.dots"
                :key="dot.label"
                class="card-list__dot"
                :class="{ 'card-list__dot--maybe': dot.maybe }"
                :style="{ '--dot-color': dot.color }"
              />
            </span>
            <span class="card-list__cost">
              <img
                v-for="(symbol, index) in manaCostSymbols(row.entry.manaCost)"
                :key="index"
                :src="manaSymbolUrl(symbol)"
                :alt="`{${symbol}}`"
                class="card-list__symbol"
                draggable="false"
              />
            </span>
            <button
              v-if="removable"
              type="button"
              class="card-list__remove"
              :title="`Remove ${row.entry.name}`"
              :aria-label="`Remove ${row.entry.name}`"
              @click.stop="emit('remove', row.entry.id)"
            >×</button>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { manaCostSymbols, manaSymbolUrl, type CardListGroup, type CardListRow, type CardpoolEntry } from '~/utils/cardpool'

const props = withDefaults(defineProps<{
  groups: CardListGroup[]
  /** The card shown large on the left (the last one hovered). */
  previewEntry?: CardpoolEntry | null
  removable?: boolean
}>(), {
  previewEntry: null,
  removable: false,
})

const emit = defineEmits<{ remove: [key: string] }>()

const visibleGroups = computed(() => props.groups.filter((group) => group.rows.length > 0))

function rowQuantity(row: CardListRow) {
  return row.quantity ?? row.entry.quantity
}

function quantityLabel(row: CardListRow) {
  return row.entry.unlimited && row.quantity === undefined ? '∞' : rowQuantity(row)
}

function groupCount(group: CardListGroup) {
  return group.rows.reduce((sum, row) => sum + (row.entry.unlimited && row.quantity === undefined ? 0 : rowQuantity(row)), 0)
}
</script>

<style lang="scss" scoped>
$maybe-color: #6fa8d6;
$faulty-color: #e0605a;
$preview-width: 230px;

.card-list {
  --deck-color: #{$color-accent};

  display: grid;
  grid-template-columns: $preview-width minmax(0, 1fr);
  align-items: start;
  gap: $spacing-6;
}

.card-list__preview {
  position: sticky;
  top: calc(var(--cardpool-sticky-top, 66px) + var(--cardpool-toolbar-height, 0px) + #{$spacing-6});
}

.card-list__preview-inner {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
}

.card-list__preview-img,
.card-list__preview-plate {
  width: 100%;
  aspect-ratio: 63 / 88;
  border-radius: 4.5% / 3.2%;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9), 0 18px 40px -16px rgba(0, 0, 0, 0.95);
}

.card-list__preview-plate {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 4px;
  padding: $spacing-4;
  background: $color-bg-elevated;
  color: $color-text-muted;
  font-family: $font-family-ui;

  span {
    color: $color-text;
    font-weight: $font-weight-semibold;
  }

  small {
    font-size: $font-size-xs;
  }
}

.card-list__preview-meta {
  display: flex;
  justify-content: space-between;
  gap: $spacing-2;
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.card-list__columns {
  column-width: 250px;
  column-gap: $spacing-6;
}

.card-list__group {
  break-inside: avoid;
  margin-bottom: $spacing-4;
}

.card-list__group-title {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-bottom: $spacing-1;
  padding-bottom: 4px;
  border-bottom: 1px solid rgba($color-accent, 0.18);
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  color: $color-text;
}

.card-list__group-count {
  color: $color-text-muted;
  font-weight: normal;
}

.card-list__rows {
  list-style: none;
}

.card-list__row {
  position: relative;
  display: flex;
  align-items: center;
  gap: $spacing-2;
  padding: 3px 6px 3px 8px;
  border-left: 2px solid transparent;
  font-size: $font-size-sm;
  line-height: 1.3;
  cursor: default;

  &:hover {
    background: rgba(255, 255, 255, 0.05);
  }

  &--in-deck {
    border-left-color: var(--deck-color);
  }

  &--maybe,
  &--reserved {
    border-left: 2px dashed rgba($maybe-color, 0.8);
  }

  &--faulty .card-list__name {
    color: $faulty-color;
  }

  &--missing .card-list__name {
    font-style: italic;
  }
}

.card-list__qty {
  flex: none;
  min-width: 1.4em;
  color: $color-text-muted;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.card-list__name {
  flex: 1 1 auto;
  min-width: 0;
  color: $color-text;
}

.card-list__flag {
  margin-left: 4px;
  padding: 0 4px;
  border: 1px solid rgba($color-accent, 0.35);
  @include ui-label(0.56rem);
  letter-spacing: 0.08em;
  color: var(--deck-color);
  white-space: nowrap;

  .card-list__row--maybe &,
  .card-list__row--reserved & {
    border-color: rgba($maybe-color, 0.5);
    color: $maybe-color;
  }

  .card-list__row--faulty & {
    border-color: rgba($faulty-color, 0.5);
    color: $faulty-color;
  }

  &--trade {
    border-color: rgba($color-accent-light, 0.6);
    color: $color-accent-light;
  }
}

.card-list__dots {
  display: inline-flex;
  flex: none;
  gap: 2px;
}

.card-list__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dot-color);

  &--maybe {
    background: transparent;
    border: 1.5px solid var(--dot-color);
  }
}

.card-list__cost {
  display: inline-flex;
  flex: none;
  gap: 1px;
}

.card-list__symbol {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
}

.card-list__remove {
  flex: none;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: $color-text-muted;
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
  opacity: 0;

  .card-list__row:hover &,
  &:focus-visible {
    opacity: 1;
  }

  &:hover {
    background: $faulty-color;
    color: #fff;
  }

  @media (hover: none) {
    opacity: 1;
  }
}

@media (max-width: $breakpoint-md) {
  .card-list {
    grid-template-columns: minmax(0, 1fr);
  }

  .card-list__preview {
    display: none;
  }
}
</style>
