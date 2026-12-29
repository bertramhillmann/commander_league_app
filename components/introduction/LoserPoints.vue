<template>
  <IntroductionChapter
    layout="stack"
    eyebrow="L‑Punkte"
    title="Verlieren lohnt sich"
    lead="L‑Punkte sind der Motor der Liga: Je schlechter dein Platz, desto mehr bekommst du. Und genau damit kommen neue Karten ins Spiel. Wer verliert, rüstet auf, und die Liga bleibt ausgeglichen."
  >
    <div class="loser">
      <ol class="loser__places">
        <li v-for="(place, position) in places" :key="position">
          <span>{{ position + 1 }}. Platz</span>
          <span class="loser__bar"><i :style="{ transform: `scaleX(${active ? place.lPoints / most : 0})`, transitionDelay: `${position * 110}ms` }" /></span>
          <b><IconsLPointIcon :size="16" />{{ germanNumber(place.lPoints) }}</b>
        </li>
      </ol>
      <div class="loser__shop">
        <span class="loser__price"><IconsLPointIcon :size="34" />{{ germanNumber(shop.loosterCost) }}</span>
        <p><strong>L‑Punkte für einen Looster:</strong> ein Extra-Booster für deinen Pool.</p>
      </div>
    </div>
    <template #notes>
      <ul>
        <li><strong>Der wichtigste Weg für neue Karten.</strong> Was im Lauf des Jahres neu in die Liga kommt, kaufen vor allem die Verlierer mit ihren L‑Punkten.</li>
        <li><strong>Wer verliert, bringt frische Karten.</strong> Über Trades landen sie früher oder später bei allen am Tisch.</li>
        <li><strong>Nicht dabei gewesen?</strong> Für verpasste Partien bekommst du trotzdem L‑Punkte.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { germanNumber } from '~/utils/introduction'

defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const { settings } = useLeagueSettings()
const shop = computed(() => settings.value.shop)
const places = computed(() => settings.value.points[4] ?? [])
const most = computed(() => Math.max(1, ...places.value.map(place => place.lPoints)))
</script>

<style lang="scss" scoped>
.loser {
  display: grid;
  gap: $spacing-4;

  // Wide screens: the places and the Looster side by side.
  @media (min-width: $breakpoint-lg) {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    align-items: center;
    gap: $spacing-8;
  }

  &__places {
    display: grid;
    gap: $spacing-2;
    padding: 0;
    list-style: none;

    li {
      display: grid;
      grid-template-columns: 4.4rem minmax(0, 1fr) 4.2rem;
      align-items: center;
      gap: $spacing-3;
    }

    b {
      font-family: $font-family-display;
      font-size: $font-size-xl;
      text-align: right;
      color: $color-accent-light;
    }
  }

  &__bar {
    height: 26px;
    background: rgba($color-accent, 0.08);

    i {
      display: block;
      height: 100%;
      background: linear-gradient(90deg, $color-primary-dark, $color-primary-light 60%, $color-accent);
      transform-origin: left;
      transition: transform 800ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }
  }

  &__shop {
    display: flex;
    align-items: center;
    gap: $spacing-4;
    padding: $spacing-4;
    border: 1px solid rgba($color-accent, 0.35);
    background: rgba(10, 9, 8, 0.8);
    line-height: 1.45;

    strong {
      font-weight: $font-weight-semibold;
    }
  }

  // The icon in front of the number; on phones centred above it, so the text keeps its room.
  &__price {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: $spacing-2;
    white-space: nowrap;
    font-family: $font-family-display;
    font-size: 2.6rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    color: $color-accent;
  }
}

@media (max-width: #{$breakpoint-lg - 1px}) {
  .loser__price {
    flex-direction: column;
    gap: 4px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .loser__bar i { transition: none; }
}
</style>
