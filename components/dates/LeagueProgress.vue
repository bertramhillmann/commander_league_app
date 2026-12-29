<template>
  <section v-if="spans.length" class="league-progress" aria-label="How far the league is">
    <div v-for="span in spans" :key="span.key" class="league-progress__span" :class="`league-progress__span--${span.key}`">
      <header class="league-progress__head">
        <h2 class="league-progress__label">{{ span.label }}</h2>
        <span class="league-progress__range">{{ formatDayRange(span.startDate, span.endDate) }}</span>
        <span class="league-progress__status">{{ span.status }}</span>
        <strong class="league-progress__percent">{{ Math.floor(span.progress * 100) }}%</strong>
      </header>
      <UIEmberBar :value="span.progress" :label="`${span.label}: share already played`" :tone="span.key === 'season' ? 'arcane' : 'ember'">
        <span
          v-for="mark in span.marks"
          :key="`${mark.kind}-${mark.at}`"
          class="league-progress__mark"
          :class="`league-progress__mark--${mark.kind}`"
          :style="{ left: `${mark.at * 100}%` }"
          :title="mark.label"
        />
      </UIEmberBar>
    </div>
    <NuxtLink v-if="link" to="/dates" class="league-progress__link">All events <span aria-hidden="true">→</span></NuxtLink>
  </section>
</template>

<script setup lang="ts">
import { buildLeagueProgress, formatDayRange } from '~/utils/leagueTimeline'

// Two burning bars: the whole league in ember, its current season in violet. Nothing shows until
// admins have set the league's start and end. link: a way to the Dates page.
defineProps<{ link?: boolean }>()

const { settings } = useLeagueSettings()
const now = useLeagueClock()
const spans = computed(() => buildLeagueProgress(settings.value, now.value))
</script>

<style lang="scss" scoped>
.league-progress {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: $spacing-6;
  width: min(100%, 72rem);
  margin: 0 auto $spacing-12;

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px $spacing-3;
    // Room for the cinders to rise into before they cross the text.
    margin-bottom: $spacing-3;
  }

  &__label {
    font-family: $font-family-display;
    font-size: $font-size-lg;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: $color-accent;
  }

  &__range {
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  &__status {
    margin-left: auto;
    color: $color-text;
    @include ui-label(0.68rem);
  }

  &__percent {
    min-width: 3.2rem;
    font-family: $font-family-display;
    font-size: 1.35rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: $color-accent;
  }

  // Season starts: a notch across the bar. Drafts: a gilt diamond on its lower edge.
  // The last day to join: an ember flag on its upper edge.
  &__mark {
    position: absolute;
    z-index: 2;

    &--season {
      top: 1px;
      bottom: 1px;
      width: 2px;
      margin-left: -1px;
      background: rgba($color-accent, 0.55);
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.7);
    }

    // Wider than the pole, so the tooltip is easy to find.
    &--deadline {
      top: -8px;
      bottom: 1px;
      width: 12px;
      margin-left: -1px;
      cursor: help;
      background: linear-gradient(90deg, $color-primary-light 0 2px, transparent 2px);
      filter: drop-shadow(0 0 4px rgba($color-primary-light, 0.7));

      &::before {
        content: '';
        position: absolute;
        top: 0;
        left: 2px;
        border-top: 4px solid transparent;
        border-bottom: 4px solid transparent;
        border-left: 7px solid $color-primary-light;
      }
    }

    &--draft {
      bottom: -6px;
      width: 11px;
      height: 11px;
      transform: translateX(-50%) rotate(45deg);
      border: 1px solid #0b0907;
      background: linear-gradient(135deg, $color-accent-light, $color-accent-dark);
    }
  }

  &__link {
    align-self: flex-end;
    margin-top: -#{$spacing-3};
    color: $color-accent;
    text-decoration: none;
    @include ui-label(0.66rem);

    &:hover {
      color: $color-accent-light;
    }
  }
}

// Phones: name and share on one line, dates and days left below.
@media (max-width: $breakpoint-sm) {
  .league-progress__head {
    display: grid;
    grid-template-columns: 1fr auto;

    .league-progress__percent { grid-area: 1 / 2; }
    .league-progress__range { grid-area: 2 / 1; }
    .league-progress__status { grid-area: 2 / 2; }
  }
}
</style>
