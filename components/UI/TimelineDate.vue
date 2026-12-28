<template>
  <!-- The date column of a timeline (shop histories, past trades): the day beside a diamond on the spine.
       The diamond takes its colour from --timeline-tone, set by the page on the entry. -->
  <div class="timeline-date" :class="{ 'timeline-date--repeat': repeat }">
    <time v-if="!repeat" class="timeline-date__text" :datetime="parts.iso">
      <span class="timeline-date__day">{{ parts.day }}</span>
      <span class="timeline-date__month">{{ parts.month }}</span>
      <span class="timeline-date__year">{{ parts.year }}</span>
    </time>
    <span class="timeline-date__node" :title="label || undefined" aria-hidden="true" />
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{
  /** A day (2026-12-19) or any date string Date can read. */
  date?: string | null
  /** Same day as the entry above: only the diamond, no date. */
  repeat?: boolean
  /** What the diamond's colour stands for, as its tooltip. */
  label?: string
}>(), {
  date: '',
  repeat: false,
  label: '',
})

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const parts = computed(() => {
  const value = props.date ?? ''
  // A plain day stays that day: read as a Date it would be midnight UTC, and a day earlier west of it.
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (day) {
    return { day: String(Number(day[3])), month: MONTHS[Number(day[2]) - 1] ?? '', year: day[1], iso: value }
  }
  const date = value ? new Date(value) : null
  if (!date || Number.isNaN(date.getTime())) return { day: '—', month: '', year: '', iso: undefined }
  return {
    day: String(date.getDate()),
    month: MONTHS[date.getMonth()] ?? '',
    year: String(date.getFullYear()),
    iso: date.toISOString(),
  }
})
</script>

<style lang="scss" scoped>
// The spine itself is drawn by the list, at $timeline-spine-x.
.timeline-date {
  --tone: var(--timeline-tone, #{$color-accent});
  position: relative;
  align-self: stretch;
  width: $timeline-date-width;
  min-height: 2.5rem;

  // A hairline from the diamond to the entry's card.
  &::after {
    content: '';
    position: absolute;
    top: $timeline-node-y;
    left: $timeline-spine-x;
    width: calc(#{$timeline-date-width} - #{$timeline-spine-x} + #{$spacing-4});
    height: 1px;
    background: linear-gradient(90deg, color-mix(in srgb, var(--tone) 70%, transparent), color-mix(in srgb, var(--tone) 15%, transparent));
    pointer-events: none;
  }

  &__text {
    display: grid;
    grid-template-columns: auto auto;
    justify-content: end;
    align-items: baseline;
    column-gap: 0.3rem;
    width: calc(#{$timeline-spine-x} - 0.9rem);
    padding-top: 0.3rem;
    text-align: right;
    line-height: 1.1;
  }

  &__day {
    font-family: $font-family-display;
    font-size: 1.3rem;
    font-weight: $font-weight-medium;
    color: $color-text;
    font-variant-numeric: tabular-nums;
  }

  &__month {
    @include ui-label(0.62rem);
    letter-spacing: 0.16em;
    color: $color-accent;
  }

  &__year {
    grid-column: 1 / -1;
    margin-top: 1px;
    font-size: 0.66rem;
    letter-spacing: 0.12em;
    color: $color-text-muted;
    font-variant-numeric: tabular-nums;
  }

  // A cut gem on the spine: a ring of page colour parts the line around it, then a halo in its tone.
  &__node {
    position: absolute;
    top: $timeline-node-y;
    left: $timeline-spine-x;
    z-index: 1;
    width: 10px;
    height: 10px;
    background:
      linear-gradient(135deg, color-mix(in srgb, var(--tone) 55%, white) 0%, var(--tone) 45%, color-mix(in srgb, var(--tone) 60%, black) 100%);
    box-shadow:
      0 0 0 3px $color-bg,
      0 0 0 4px color-mix(in srgb, var(--tone) 40%, transparent),
      0 0 14px 2px color-mix(in srgb, var(--tone) 35%, transparent);
    transform: translate(-50%, -50%) rotate(45deg);
  }

  // More on the same day: a smaller stone, no date.
  &--repeat &__node {
    width: 7px;
    height: 7px;
    box-shadow:
      0 0 0 3px $color-bg,
      0 0 10px 1px color-mix(in srgb, var(--tone) 25%, transparent);
  }
}

// One column on phones: the date sits above its card, the diamond before it, no spine.
@media (max-width: $breakpoint-sm) {
  .timeline-date {
    display: flex;
    align-items: center;
    gap: $spacing-2;
    width: auto;
    min-height: 0;

    &::after {
      display: none;
    }

    &__text {
      display: flex;
      align-items: baseline;
      gap: 0.35rem;
      width: auto;
      padding: 0;
      order: 1;
    }

    &__day {
      font-size: 1.05rem;
    }

    &__year {
      margin: 0;
    }

    &__node {
      position: static;
      flex-shrink: 0;
      width: 8px;
      height: 8px;
      margin: 0 2px;
      box-shadow: 0 0 8px 1px color-mix(in srgb, var(--tone) 35%, transparent);
      transform: rotate(45deg);
    }

    &--repeat {
      display: none;
    }
  }
}
</style>
