<template>
  <!-- L-Points in a trade, shown like one of its cards: the coin as its art, the amount below. -->
  <span class="l-point-card" role="img" :aria-label="`${amount} L-Points`">
    <span class="l-point-card__art"><img :src="iconUrl" alt="" class="l-point-card__coin" /></span>
    <span class="l-point-card__text">
      <strong class="l-point-card__amount" :class="{ 'l-point-card__amount--long': amount.length > 5 }">{{ amount }}</strong>
      <span class="l-point-card__unit">L-Points</span>
    </span>
  </span>
</template>

<script setup lang="ts">
import iconUrl from '~/assets/img/icons/l_points.svg'
import { formatLoosterPoints } from '~/utils/loosterPoints'

const props = defineProps<{ points: number }>()
const amount = computed(() => formatLoosterPoints(props.points))
</script>

<style lang="scss" scoped>
// Everything scales with the card's width, so it fits wherever card images do.
.l-point-card {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  width: 100%;
  aspect-ratio: 63 / 88;
  overflow: hidden;
  border: 1px solid rgba($color-arcane-light, 0.4);
  border-radius: 4.5% / 3.2%;
  background: linear-gradient(180deg, #1b1030, #0c0716);
  box-shadow: 0 8px 16px -10px rgba(0, 0, 0, 0.9);
}

.l-point-card__art {
  flex: 1;
  display: grid;
  place-items: center;
  min-height: 0;
  margin: 5cqw 5cqw 0;
  border: 1px solid rgba($color-arcane-light, 0.22);
  background: radial-gradient(75% 70% at 50% 45%, rgba($color-arcane, 0.6), rgba($color-arcane-dark, 0.35) 60%, #0a0612);
}

.l-point-card__coin {
  width: 58cqw;
  height: 58cqw;
  filter: drop-shadow(0 3cqw 4cqw rgba(0, 0, 0, 0.6));
}

.l-point-card__text {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.5cqw;
  padding: 5cqw 4cqw 7cqw;
  font-family: $font-family-ui;
  line-height: 1;
  white-space: nowrap;
}

.l-point-card__amount {
  font-size: 24cqw;
  font-weight: $font-weight-semibold;
  color: $color-text;

  &--long {
    font-size: 17cqw;
  }
}

.l-point-card__unit {
  font-size: 12.5cqw;
  letter-spacing: 0.04em;
  color: #b795f7;
}
</style>
