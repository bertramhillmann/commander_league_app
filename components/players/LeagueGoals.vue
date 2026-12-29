<template>
  <!-- What the league rules still ask of this player (utils/leagueGoals), in the head of their page. -->
  <section class="league-goals" aria-label="League goals">
    <ul class="league-goals__list">
      <li
        v-for="goal in goals.goals"
        :key="goal.key"
        class="league-goals__goal"
        :class="{ 'league-goals__goal--done': goal.done }"
        :title="goal.rule"
      >
        <span class="league-goals__label">{{ goal.label }}</span>
        <span class="league-goals__value">
          <span v-if="goal.done" class="league-goals__tick" role="img" aria-label="Reached">✓</span>
          {{ goal.current ?? '–' }}<small>/{{ goal.target }}</small>
        </span>
        <span v-if="goal.key === 'colors'" class="league-goals__colors">
          <img
            v-for="entry in coverage?.colors ?? []"
            :key="entry.color"
            :src="manaSymbolUrl(entry.color)"
            :alt="`${MAGIC_COLOR_NAMES[entry.color]}: ${entry.state === 'counted' ? 'covered' : 'missing'}`"
            class="league-goals__color"
            :class="{ 'league-goals__color--missing': entry.state !== 'counted' }"
            draggable="false"
          />
        </span>
        <span v-else class="league-goals__track" aria-hidden="true">
          <span class="league-goals__fill" :style="{ width: `${Math.min(1, (goal.current ?? 0) / goal.target) * 100}%` }" />
        </span>
      </li>
    </ul>

    <ul v-if="!compact && goals.steps.length" class="league-goals__steps">
      <li v-for="step in goals.steps" :key="step">{{ step }}</li>
    </ul>
    <p v-else-if="!compact && goals.complete" class="league-goals__steps league-goals__steps--done">All goals reached</p>
  </section>
</template>

<script setup lang="ts">
import { manaSymbolUrl } from '~/utils/cardpool'
import { MAGIC_COLOR_NAMES, type PlayerColorCoverage } from '~/utils/commanderColors'
import type { LeagueGoals } from '~/utils/leagueGoals'

defineProps<{
  goals: LeagueGoals
  coverage: PlayerColorCoverage | null
  /** Only the numbers, without what to do next (tabs where the page head is folded). */
  compact?: boolean
}>()
</script>

<style lang="scss" scoped>
.league-goals {
  margin-top: $spacing-4;
}

.league-goals__list,
.league-goals__steps {
  margin: 0;
  padding: 0;
  list-style: none;
}

.league-goals__list {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
}

.league-goals__goal {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: baseline;
  gap: 6px $spacing-3;
  min-width: 9.5rem;
  padding: 7px 10px 8px;
  background: rgba(5, 4, 4, 0.7);
}

.league-goals__label {
  @include ui-label(0.62rem);
  color: $color-text-muted;
}

.league-goals__value {
  color: $color-text;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  font-variant-numeric: tabular-nums;
  text-align: right;

  small {
    color: $color-text-muted;
    font-size: inherit;
    font-weight: $font-weight-normal;
  }
}

.league-goals__tick {
  color: $color-mmr;
}

.league-goals__track,
.league-goals__colors {
  grid-column: 1 / -1;
  align-self: center;
}

.league-goals__track {
  height: 4px;
  // As high as the mana symbols beside it, so the three boxes line up.
  margin: 5px 0;
  background: rgba($color-text-muted, 0.25);
}

.league-goals__fill {
  display: block;
  height: 100%;
  background: $color-accent;

  .league-goals__goal--done & { background: $color-mmr; }
}

.league-goals__colors {
  display: flex;
  gap: 5px;
  height: 14px;
}

.league-goals__color {
  width: 14px;
  height: 14px;

  &--missing {
    filter: grayscale(1);
    opacity: 0.35;
  }
}

.league-goals__steps {
  display: grid;
  gap: 2px;
  margin-top: $spacing-3;
  color: $color-text;
  font-size: $font-size-sm;
  // Readable on the artwork behind the page head.
  text-shadow: 0 1px 4px #000;

  li::before {
    content: '◆';
    margin-right: $spacing-2;
    color: $color-accent;
    font-size: 0.55em;
    vertical-align: 0.25em;
  }

  &--done { color: $color-mmr; }
}

@media (max-width: $breakpoint-md) {
  .league-goals__goal {
    flex: 1 1 9rem;
    min-width: 0;
  }
}
</style>
