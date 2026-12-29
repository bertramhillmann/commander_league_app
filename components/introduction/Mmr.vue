<template>
  <IntroductionChapter
    eyebrow="Commander-MMR"
    title="Jeder Platz zählt"
    lead="Jede Partie misst deinen Commander an allen am Tisch. Probier aus, was dein Platz bringt, gegen schwächere, gleich starke oder stärkere Gegner."
  >
    <div class="mmr">
      <fieldset class="mmr__choice">
        <legend>Wie stark ist der Tisch?</legend>
        <button v-for="(pod, key) in PODS" :key="key" type="button" :aria-pressed="strength === key" @click="strength = key">{{ pod.label }}</button>
      </fieldset>
      <fieldset class="mmr__choice">
        <legend>Dein Platz</legend>
        <button v-for="place in 4" :key="place" type="button" :aria-pressed="placement === place" @click="placement = place">{{ place }}.</button>
      </fieldset>

      <TransitionGroup tag="ol" name="mmr-row" class="mmr__pod">
        <li v-for="row in rows" :key="row.id" class="mmr__row" :class="{ 'mmr__row--you': row.id === 'you' }">
          <span class="mmr__place">{{ row.placement }}.</span>
          <span class="mmr__name">{{ row.name }}</span>
          <span class="mmr__delta" :class="row.delta > 0 ? 'is-up' : 'is-down'">{{ signed(row.delta) }}</span>
          <span class="mmr__value"><IconsTierIcon :tier="row.tier" :size="20" />{{ germanNumber(row.newMMR, 0) }}</span>
        </li>
      </TransitionGroup>
    </div>
    <template #notes>
      <ul>
        <li><strong>Gegen Stärkere zu gewinnen, bringt mehr.</strong> Gegen Schwächere zu verlieren, kostet mehr.</li>
        <li><strong>Der beste Stand zählt.</strong> Ein schlechter Abend kostet dich den Bestwert nicht.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { calculateCommanderMMRChanges, getCommanderTierFromMMR, getInitialCommanderMMR } from '~/composables/useCommanderMMR'
import { germanNumber, signed } from '~/utils/introduction'

defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const start = getInitialCommanderMMR()
const PODS = {
  weaker: { label: 'Schwächer', gap: -250 },
  equal: { label: 'Gleich', gap: 0 },
  stronger: { label: 'Stärker', gap: 350 },
}
const strength = ref<keyof typeof PODS>('equal')
const placement = ref(1)

// The league's own calculation, on a made-up pod.
const rows = computed(() => {
  const others = [1, 2, 3, 4].filter(place => place !== placement.value)
  const pod = [
    { commanderId: 'you', currentMMR: start, placement: placement.value },
    ...others.map((place, position) => ({ commanderId: `rival-${position}`, currentMMR: start + PODS[strength.value].gap, placement: place })),
  ]
  return calculateCommanderMMRChanges(pod).map(change => ({
    ...change,
    id: change.commanderId,
    name: change.commanderId === 'you' ? 'Dein Commander' : `Commander ${'ABC'[Number(change.commanderId.slice(-1))]}`,
    tier: getCommanderTierFromMMR(change.newMMR),
  }))
})
</script>

<style lang="scss" scoped>
.mmr {
  display: grid;
  gap: $spacing-3;

  &__choice {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    border: 0;

    legend {
      margin-bottom: 4px;
      @include ui-label(0.64rem);
      color: $color-text-muted;
    }

    button {
      flex: 1;
      min-height: 42px;
      border: 1px solid rgba($color-accent, 0.25);
      background: rgba(10, 9, 8, 0.8);
      color: $color-text;
      font-family: $font-family-ui;
      font-weight: $font-weight-medium;
      cursor: pointer;
      transition: background $transition-base, color $transition-base;

      &[aria-pressed='true'] {
        border-color: $color-accent-light;
        background: $color-accent;
        color: $color-text-inverse;
      }
    }
  }

  &__pod {
    display: grid;
    padding: 0;
    list-style: none;
    background: rgba(10, 9, 8, 0.8);
  }

  &__row {
    display: grid;
    grid-template-columns: 1.6rem minmax(0, 1fr) auto 5.4rem;
    align-items: center;
    gap: $spacing-2;
    padding: 7px $spacing-3;
    border-bottom: 1px solid $border-color;
    color: $color-text-muted;
    font-variant-numeric: tabular-nums;

    &--you {
      background: linear-gradient(90deg, rgba($color-primary, 0.5), rgba($color-primary-dark, 0.25));
      color: $color-text;
      font-weight: $font-weight-semibold;
    }
  }

  &__place {
    color: $color-accent;
  }

  &__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__delta {
    &.is-up { color: $color-mmr; }
    &.is-down { color: $color-alert; }
  }

  &__value {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
  }
}

.mmr-row-move {
  transition: transform 380ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

@media (prefers-reduced-motion: reduce) {
  .mmr-row-move { transition: none; }
}
</style>
