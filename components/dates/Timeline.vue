<template>
  <ol class="timeline">
    <li
      v-for="entry in entries"
      :key="entry.id"
      class="timeline__entry"
      :class="[`timeline__entry--${entry.kind}`, `timeline__entry--${entry.state}`]"
      :aria-current="entry.kind === 'today' ? 'date' : undefined"
      :title="entry.kind === 'deadline' ? entry.hint : undefined"
    >
      <time class="timeline__date" :datetime="entry.date">
        <span class="timeline__day">{{ formatDay(entry.date, { day: 'numeric', month: 'short' }) }}</span>
        <span class="timeline__weekday">{{ formatDay(entry.date, { weekday: 'short' }) }} · {{ entry.date.slice(0, 4) }}</span>
      </time>
      <span class="timeline__node" aria-hidden="true" />

      <div class="timeline__body">
        <p v-if="entry.kind === 'today'" class="timeline__today">Today</p>

        <template v-else-if="entry.kind === 'start' || entry.kind === 'end'">
          <h3 class="timeline__title">{{ entry.title }}</h3>
          <p class="timeline__note">
            <template v-if="entry.kind === 'start' && entry.range">
              {{ formatDayRange(entry.range.startDate, entry.range.endDate) }}
              · {{ daysBetween(entry.range.startDate, entry.range.endDate) + 1 }} days
            </template>
            <span class="timeline__relative">{{ relativeDay(entry.days) }}</span>
          </p>
        </template>

        <DatesDraftPlate v-else-if="entry.kind === 'draft'" :draft="entry.draft" :number="entry.number">
          {{ formatDay(entry.date, { weekday: 'long', day: 'numeric', month: 'long' }) }} · {{ relativeDay(entry.days) }}
        </DatesDraftPlate>

        <DatesGameNightCard
          v-else-if="entry.kind === 'game-night'"
          :night="entry.night"
          :days="entry.days"
          :past="entry.state === 'past'"
        />

        <template v-else-if="entry.kind === 'deadline'">
          <h3 class="timeline__title">{{ entry.title }}</h3>
          <p class="timeline__note">
            <span>{{ entry.state === 'past' ? 'New players had to play their first counting game by this day' : 'New players play their first counting game by this day' }}</span>
            <span class="timeline__relative">{{ entry.state === 'today' ? 'today' : relativeDay(entry.days) }}</span>
          </p>
          <p v-if="entry.state !== 'past'" class="timeline__text timeline__text--hint">{{ entry.hint }}</p>
        </template>

        <template v-else>
          <h3 class="timeline__title">
            <span class="timeline__seal">League event</span>
            {{ entry.event.title }}
          </h3>
          <p class="timeline__note">
            <template v-if="entry.event.endDate">{{ formatDayRange(entry.event.date, entry.event.endDate) }}</template>
            <span class="timeline__relative">{{ entry.state === 'today' ? 'today' : relativeDay(entry.days) }}</span>
          </p>
          <p v-if="entry.event.note" class="timeline__text">{{ entry.event.note }}</p>
        </template>
      </div>
    </li>
  </ol>
</template>

<script setup lang="ts">
import { daysBetween, formatDay, formatDayRange, relativeDay, type TimelineEntry } from '~/utils/leagueTimeline'

defineProps<{ entries: TimelineEntry[] }>()
</script>

<style lang="scss" scoped>
.timeline {
  --date-width: 7rem;
  --spine-width: 2.5rem;

  position: relative;
  margin: 0;
  padding: 0;
  list-style: none;

  // The spine: what has passed lies in ash, what is to come in gilt (see __entry).
  &__entry {
    position: relative;
    display: grid;
    grid-template-columns: var(--date-width) var(--spine-width) minmax(0, 1fr);
    align-items: start;
    padding-bottom: $spacing-8;

    &::before {
      content: '';
      position: absolute;
      top: 1rem;
      bottom: -1rem;
      left: calc(var(--date-width) + var(--spine-width) / 2 - 1px);
      width: 2px;
      background: rgba($color-accent, 0.3);
    }

    &:last-child {
      padding-bottom: 0;

      &::before { display: none; }
    }

    &--past::before { background: $color-primary-dark; }

    &--past {
      .timeline__date,
      .timeline__body { opacity: 0.55; }

      &:hover .timeline__body { opacity: 0.85; }
    }
  }

  &__date {
    display: flex;
    flex-direction: column;
    text-align: right;
    font-family: $font-family-ui;
  }

  &__day {
    font-size: $font-size-lg;
    font-weight: $font-weight-semibold;
    line-height: 1.9rem;
    white-space: nowrap;
    color: $color-text;
  }

  &__weekday {
    margin-top: -4px;
    font-size: $font-size-xs;
    white-space: nowrap;
    color: $color-text-muted;
  }

  &__node {
    position: relative;
    z-index: 1;
    justify-self: center;
    width: 12px;
    height: 12px;
    margin-top: 0.55rem;
    border: 1px solid $color-accent;
    background: #0b0907;
    transform: rotate(45deg);

    .timeline__entry--start & { background: $color-accent; }

    .timeline__entry--draft & {
      width: 16px;
      height: 16px;
      margin-top: 0.45rem;
      border-color: $color-primary-light;
      background: $color-primary;
      box-shadow: 0 0 10px rgba($color-primary-light, 0.6);
    }

    // The last day to join: a hollow ember diamond.
    .timeline__entry--deadline & {
      border-color: $color-primary-light;
      box-shadow: 0 0 6px rgba($color-primary-light, 0.5);
    }

    // A player's game night proposal: a small jade dot, not a diamond, for it is no league event.
    .timeline__entry--game-night & {
      width: 8px;
      height: 8px;
      margin-top: 0.7rem;
      border-color: rgba($color-secondary, 0.8);
      border-radius: 50%;
      background: rgba($color-secondary, 0.35);
      transform: none;
    }

    .timeline__entry--today & {
      border-color: #f48034;
      background: $color-primary-light;
      box-shadow: 0 0 14px 3px rgba($color-primary-light, 0.7);
    }
  }

  // Lifted off the backdrop: a dark halo keeps the text legible over the sparks,
  // and the deep shadow under the draft plates sets them hovering above it.
  &__date {
    text-shadow: 0 2px 12px rgba(0, 0, 0, 0.9);
  }

  &__body {
    min-width: 0;
    padding-left: $spacing-3;
    text-shadow: 0 2px 12px rgba(0, 0, 0, 0.9);
    transition: opacity $transition-base;

    :deep(.draft-plate) {
      box-shadow:
        0 30px 60px -20px rgba(0, 0, 0, 0.95),
        0 0 70px -10px rgba($color-primary, 0.35),
        0 0 28px -6px rgba($color-accent, 0.35),
        inset 0 0 0 3px rgba(10, 9, 8, 0.9),
        inset 0 0 0 4px rgba($color-accent, 0.12);
    }
  }

  // Free-floating: each entry's content scrolls a little faster than the page (it
  // comes in lower and leaves higher than the spine), so it reads as hovering
  // in front of the timeline and the sparks. Level with its date mid-screen.
  @supports (animation-timeline: view()) {
    @media (prefers-reduced-motion: no-preference) {
      &__body {
        animation: timeline-float linear both;
        animation-timeline: view();
      }
    }
  }

  &__title {
    font-family: $font-family-display;
    font-size: $font-size-lg;
    font-weight: $font-weight-semibold;
    line-height: 1.9rem;
    letter-spacing: 0.03em;
    color: $color-text;
    overflow-wrap: anywhere;

    .timeline__entry--start & {
      font-size: $font-size-xl;
      color: $color-accent;
    }

    .timeline__entry--end & { color: $color-text-muted; }

    .timeline__entry--deadline & { color: $color-primary-light; }
  }

  &__note {
    display: flex;
    flex-wrap: wrap;
    gap: 0 $spacing-3;
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  &__relative { color: $color-accent-dark; }

  // Organised by the league: the gilt seal the draft plates carry too (DatesDraftPlate).
  &__seal {
    display: inline-block;
    margin-right: $spacing-2;
    padding: 3px 7px;
    line-height: 1.2;
    vertical-align: 0.3em;
    background: linear-gradient(180deg, $color-accent-light, $color-accent);
    color: $color-text-inverse;
    text-shadow: none;
    @include ui-label(0.56rem);
    letter-spacing: 0.16em;
  }

  // Game nights are the players' own: their day stays in the background.
  &__entry--game-night &__day {
    font-size: $font-size-base;
    color: $color-text-muted;
  }

  &__text {
    max-width: 40rem;
    margin-top: $spacing-1;
    color: $color-text;
    font-size: $font-size-sm;
    overflow-wrap: anywhere;

    &--hint { color: $color-accent; }
  }

  &__today {
    display: flex;
    align-items: center;
    gap: $spacing-3;
    height: 1.9rem;
    color: $color-primary-light;
    @include ui-label(0.8rem);

    &::after {
      content: '';
      flex: 1;
      height: 1px;
      background: linear-gradient(90deg, rgba($color-primary-light, 0.8), transparent);
    }
  }
}

@keyframes timeline-float {
  from { transform: translateY(28px); }
  to { transform: translateY(-28px); }
}

@media (max-width: $breakpoint-sm) {
  .timeline {
    --date-width: 0px;
    --spine-width: 1.5rem;

    &__entry {
      grid-template-columns: var(--spine-width) minmax(0, 1fr);
      padding-bottom: $spacing-6;
    }

    &__date {
      grid-column: 2;
      grid-row: 1;
      flex-direction: row;
      align-items: baseline;
      gap: $spacing-2;
      padding-left: $spacing-3;
      text-align: left;
    }

    &__weekday { margin-top: 0; }

    &__node {
      grid-column: 1;
      grid-row: 1;
    }

    &__body {
      grid-column: 2;
      grid-row: 2;
    }
  }
}
</style>
