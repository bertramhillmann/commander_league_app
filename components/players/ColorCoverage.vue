<template>
  <!-- The colour rule (utils/commanderColors): which colours a player's commanders cover. -->
  <div
    v-if="coverage"
    class="color-coverage"
    :class="[`color-coverage--${coverage.status}`, { 'color-coverage--detailed': detailed }]"
    :title="detailed ? undefined : tooltip"
    :aria-label="ariaLabel"
    role="group"
  >
    <template v-if="detailed">
      <div class="color-coverage__head">
        <span class="color-coverage__label">Colours</span>
        <span class="color-coverage__count">{{ coverage.countedCount }}/5</span>
        <span v-if="coverage.status === 'disqualified'" class="color-coverage__badge">Disqualified</span>
        <span v-else-if="coverage.status === 'complete'" class="color-coverage__badge">All colours covered</span>
        <span class="color-coverage__rule">
          Every colour must appear among commanders with {{ coverage.minimumGames }}+ games by the end of the league.
        </span>
      </div>
      <!-- The commanders behind a colour show only on hover (or focus / tap) of its symbol. -->
      <ul class="color-coverage__list">
        <li
          v-for="entry in coverage.colors"
          :key="entry.color"
          class="color-coverage__entry"
          :class="`color-coverage__entry--${entry.state}`"
          tabindex="0"
        >
          <img :src="manaSymbolUrl(entry.color)" :alt="MAGIC_COLOR_NAMES[entry.color]" class="color-coverage__symbol" :style="symbolStyle" draggable="false" />
          <span class="color-coverage__popover" role="tooltip">
            <span class="color-coverage__popover-title">{{ MAGIC_COLOR_NAMES[entry.color] }}</span>
            <template v-if="entry.state === 'missing'">
              <span class="color-coverage__popover-empty">not played yet</span>
            </template>
            <template v-else>
              <span v-for="commander in entry.commanders" :key="commander.name" class="color-coverage__popover-commander">
                {{ commander.name }}<span v-if="!commander.counts" class="color-coverage__games" :aria-label="`${commander.games} of ${coverage.minimumGames} games: does not count yet`">{{ commander.games }}/{{ coverage.minimumGames }}</span>
              </span>
            </template>
          </span>
        </li>
      </ul>
    </template>

    <template v-else>
      <img
        v-for="entry in coverage.colors"
        :key="entry.color"
        :src="manaSymbolUrl(entry.color)"
        alt=""
        class="color-coverage__symbol"
        :class="`color-coverage__symbol--${entry.state}`"
        :style="symbolStyle"
        draggable="false"
      />
      <span v-if="coverage.status === 'disqualified'" class="color-coverage__badge">DQ</span>
    </template>
  </div>
</template>

<script setup lang="ts">
import { manaSymbolUrl } from '~/utils/cardpool'
import { describeColorCoverage, MAGIC_COLOR_NAMES, type PlayerColorCoverage } from '~/utils/commanderColors'

const props = withDefaults(defineProps<{
  coverage?: PlayerColorCoverage | null
  /** Pixel size of a mana symbol. */
  size?: number
  /** A labelled list with the commanders behind every colour (player page). */
  detailed?: boolean
}>(), { coverage: null, size: 16, detailed: false })

const symbolStyle = computed(() => ({ width: `${props.size}px`, height: `${props.size}px` }))
const tooltip = computed(() => (props.coverage ? describeColorCoverage(props.coverage) : ''))
const ariaLabel = computed(() => {
  const coverage = props.coverage
  if (!coverage) return undefined
  const missing = coverage.missing.map((color) => MAGIC_COLOR_NAMES[color]).join(', ')
  return `${coverage.countedCount} of 5 colours covered${missing ? `; missing ${missing}` : ''}`
})
</script>

<style lang="scss" scoped>
.color-coverage {
  display: inline-flex;
  align-items: center;
  gap: 3px;

  &__symbol {
    flex: none;
    border-radius: 50%;
    transition: opacity $transition-base, filter $transition-base;

    // Played, but only on commanders still short of the minimum games.
    &--pending {
      opacity: 0.55;
      box-shadow: 0 0 0 1px rgba($color-warning, 0.9);
    }

    &--missing {
      opacity: 0.18;
      filter: grayscale(1);
    }
  }

  &__badge {
    margin-left: $spacing-1;
    padding: 0 $spacing-1;
    border: 1px solid currentColor;
    font-size: 0.62rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    line-height: 1.5;
  }

  &--disqualified &__badge {
    color: $color-alert;
  }

  &--complete &__badge {
    color: $color-success;
  }

  // ── Player page ────────────────────────────────────────────────────────────

  &--detailed {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: $spacing-2;
    padding: $spacing-3 $spacing-4;
    border: 1px solid rgba($color-accent, 0.18);
    background: rgba($color-bg-elevated, 0.6);
  }

  // Not enough colours (yet, or for good): red. All five covered: green.
  &--detailed#{&}--open,
  &--detailed#{&}--disqualified {
    border-color: rgba($color-alert, 0.6);
    background: rgba($color-alert, 0.08);

    .color-coverage__count {
      color: $color-alert;
    }
  }

  &--detailed#{&}--complete {
    border-color: rgba($color-success, 0.6);
    background: rgba($color-success, 0.08);

    .color-coverage__count {
      color: $color-success;
    }
  }

  &--detailed &__badge {
    margin-left: 0;
  }

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: $spacing-1 $spacing-3;
  }

  &__label {
    font-size: $font-size-sm;
    font-weight: 600;
    color: $color-text;
  }

  &__count {
    font-size: $font-size-sm;
    color: $color-accent;
    font-variant-numeric: tabular-nums;
  }

  &__rule {
    font-size: $font-size-xs;
    color: $color-text-muted;
  }

  &__list {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-2;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__entry {
    position: relative;
    display: flex;
    border-radius: 50%;
    font-size: $font-size-xs;
    color: $color-text;
    cursor: help;
    outline: none;

    &:focus-visible .color-coverage__symbol {
      box-shadow: 0 0 0 2px rgba($color-accent, 0.9);
    }

    &:hover .color-coverage__popover,
    &:focus .color-coverage__popover,
    &:focus-within .color-coverage__popover {
      visibility: visible;
      opacity: 1;
      transform: translateY(0);
    }

    // The last symbols open their popover leftwards, so it stays on narrow screens.
    &:nth-child(n + 4) .color-coverage__popover {
      left: auto;
      right: 0;
    }

    &--pending .color-coverage__symbol {
      opacity: 0.55;
      box-shadow: 0 0 0 1px rgba($color-warning, 0.9);
    }

    &--missing {
      color: $color-text-muted;

      .color-coverage__symbol {
        opacity: 0.18;
        filter: grayscale(1);
      }
    }
  }

  &__popover {
    position: absolute;
    top: calc(100% + #{$spacing-2});
    left: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: max-content;
    max-width: 16rem;
    padding: $spacing-2 $spacing-3;
    border: 1px solid rgba($color-accent, 0.35);
    background: $color-bg-elevated;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
    line-height: 1.35;
    pointer-events: none;
    visibility: hidden;
    opacity: 0;
    transform: translateY(-2px);
    transition: opacity $transition-fast, transform $transition-fast, visibility $transition-fast;
  }

  &__popover-title {
    font-weight: 600;
    color: $color-accent;
  }

  &__popover-empty {
    color: $color-text-muted;
  }

  &__games {
    margin-left: 0.3em;
    color: $color-warning;
    font-variant-numeric: tabular-nums;
  }
}
</style>
