<template>
  <IntroductionChapter
    layout="flip"
    eyebrow="Erlaubte Sets"
    title="Nur was mal Standard war"
    lead="Neue Karten kommen nur aus Sets, die einmal in Standard legal waren, von Alpha bis heute. Keine Commander-Decks, keine Reprint-Sammlungen: So bleiben die typischen Staples und Powerhouses draußen, und jeder Pool fühlt sich an wie die eigene Sammlung damals auf dem Schulhof."
  >
    <div class="sets">
      <!-- The list of /rules/sets, scrolling by on its own. -->
      <div class="sets__window" aria-hidden="true">
        <header class="sets__head">
          <span>Erlaubte Sets</span>
          <strong>{{ STANDARD_SETS.length }}</strong>
        </header>
        <div class="sets__viewport">
          <div class="sets__reel" :class="{ 'sets__reel--running': active }">
            <!-- Twice, so the end runs straight on into the beginning. -->
            <template v-for="copy in 2" :key="copy">
              <template v-for="group in years" :key="`${copy}-${group.year}`">
                <p class="sets__year">{{ group.year }}</p>
                <span v-for="set in group.sets" :key="`${copy}-${set.code}`" class="sets__tile">
                  <span class="sets__symbol" :style="{ '--symbol': `url('${setSymbolUrl(set.code)}')` }" />
                  <span class="sets__text">
                    <span class="sets__name">{{ set.name }}</span>
                    <span class="sets__code">{{ set.code.toUpperCase() }}</span>
                  </span>
                </span>
              </template>
            </template>
          </div>
        </div>
      </div>

      <ul class="sets__out" aria-label="Nicht erlaubt">
        <li>Commander-Decks</li>
        <li>Masters-Reprints</li>
        <li>Secret Lair</li>
      </ul>
      <NuxtLink to="/rules/sets" class="sets__link">Alle {{ STANDARD_SETS.length }} Sets ansehen</NuxtLink>
    </div>
    <template #notes>
      <ul>
        <li><strong>Von Alpha bis heute.</strong> Jedes Core Set und jede Expansion, die je in Standard legal war.</li>
        <li><strong>Eine Liga wie keine andere.</strong> Decks, die man so noch nicht gesehen hat, statt der immer gleichen Commander-Listen.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { setSymbolUrl, STANDARD_SETS } from '~/utils/standardSets'

defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

// Every third set, newest first: enough to show the range without loading every symbol.
const years = computed(() => {
  const groups: Array<{ year: string, sets: typeof STANDARD_SETS }> = []
  STANDARD_SETS.filter((_set, position) => position % 3 === 0).forEach((set) => {
    const year = set.released.slice(0, 4)
    const group = groups.at(-1)
    if (group?.year === year) group.sets.push(set)
    else groups.push({ year, sets: [set] })
  })
  return groups
})
</script>

<style lang="scss" scoped>
.sets {
  display: grid;
  // minmax(0, …): the long set names, kept on one line, must not widen the column.
  grid-template-columns: minmax(0, 1fr);
  gap: $spacing-3;
  justify-items: center;
}

.sets__window {
  width: min(100%, 30rem);
  border: 1px solid rgba($color-accent, 0.3);
  background: rgba(5, 4, 4, 0.9);
  box-shadow: 0 1.5rem 3.5rem -1rem #000, 0 0 3rem -1rem rgba($color-accent, 0.2);
}

.sets__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: $spacing-3 $spacing-4;
  border-bottom: 1px solid rgba($color-accent, 0.2);

  span {
    @include ui-label(0.66rem);
    letter-spacing: 0.22em;
    color: $color-accent;
  }

  strong {
    font-family: $font-family-display;
    font-size: 1.4rem;
    color: $color-accent-light;
  }
}

.sets__viewport {
  height: min(46dvh, 26rem);
  overflow: hidden;
  mask-image: linear-gradient(180deg, transparent, #000 14%, #000 86%, transparent);
}

.sets__reel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  padding: $spacing-3 $spacing-4;

  &--running {
    animation: sets-scroll 70s linear infinite;
  }
}

.sets__year {
  margin-top: $spacing-2;
  font-family: $font-family-display;
  font-size: 1.15rem;
  font-weight: $font-weight-semibold;
  color: $color-text-muted;
}

.sets__tile {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  padding: $spacing-2 $spacing-3;
  border: 1px solid rgba($color-accent, 0.16);
  background:
    radial-gradient(90% 120% at 0% 50%, rgba($color-accent, 0.07), transparent 60%),
    linear-gradient(180deg, #14110e, #0a0908);
}

// The symbol as a stencil for gilt, as on /rules/sets.
.sets__symbol {
  flex: none;
  width: 1.7rem;
  height: 1.7rem;
  background: linear-gradient(160deg, $color-accent-light, $color-accent 50%, $color-accent-dark);
  -webkit-mask: var(--symbol) center / contain no-repeat;
  mask: var(--symbol) center / contain no-repeat;
}

.sets__text {
  display: flex;
  flex: 1;
  align-items: baseline;
  justify-content: space-between;
  gap: $spacing-2;
  min-width: 0;
}

.sets__name {
  overflow: hidden;
  font-size: $font-size-sm;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sets__code {
  @include ui-label(0.6rem);
  color: $color-text-muted;
}

// What does not get in: struck through.
.sets__out {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  padding: 0;
  list-style: none;

  li {
    padding: 4px 10px;
    border: 1px solid rgba($color-alert, 0.4);
    background: rgba($color-alert, 0.06);
    color: rgba($color-text, 0.6);
    font-size: $font-size-xs;
    text-decoration: line-through;
    text-decoration-color: $color-alert;
  }
}

.sets__link {
  padding: 10px $spacing-6;
  @include button-minor(0.66rem);
}

// Phones: the lead already names what stays out.
@media (max-width: #{$breakpoint-lg - 1px}) {
  .sets__viewport {
    height: 24dvh;
  }

  .sets__out {
    display: none;
  }
}

@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 700px) {
  .sets__viewport {
    height: 22dvh;
  }
}

@keyframes sets-scroll {
  to { transform: translateY(-50%); }
}

@media (prefers-reduced-motion: reduce) {
  .sets__reel--running {
    animation: none;
  }
}
</style>
