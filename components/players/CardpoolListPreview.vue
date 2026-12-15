<template>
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
</template>

<script setup lang="ts">
// The last hovered card, large beside the list view. It takes the card from the
// panel itself instead of through the list's props: a hover then re-renders only
// this, not every row of the list.
import type { ComputedRef } from 'vue'
import type { CardpoolEntry } from '~/utils/cardpool'

const previewEntry = inject<ComputedRef<CardpoolEntry | null> | null>('cardpool-list-preview', null)
</script>

<style lang="scss" scoped>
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
</style>
