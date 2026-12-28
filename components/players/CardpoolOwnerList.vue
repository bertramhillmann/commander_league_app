<template>
  <ul class="card-owners" aria-label="Owners">
    <li v-for="owner in owners" :key="owner.key" class="card-owners__row" :style="{ '--owner-color': owner.color }">
      <span class="card-owners__swatch" aria-hidden="true" />
      <span class="card-owners__name">{{ owner.name }}</span>
      <span class="card-owners__meta">{{ owner.note }}</span>
    </li>
  </ul>
</template>

<script setup lang="ts">
// Who owns a card, each player in their colour (context menu and tap popover of /cardpool).
import type { CardOwnerRow } from '~/utils/cardpool'

defineProps<{ owners: CardOwnerRow[] }>()
</script>

<style lang="scss" scoped>
.card-owners {
  display: flex;
  flex-direction: column;
  gap: 4px;
  list-style: none;
}

.card-owners__row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-family: $font-family-ui;
  font-size: $font-size-sm;
}

.card-owners__swatch {
  flex: none;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--owner-color);
}

.card-owners__name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--owner-color);
  font-weight: $font-weight-semibold;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-owners__meta {
  flex: none;
  color: $color-text-muted;
  font-size: $font-size-xs;
}
</style>
