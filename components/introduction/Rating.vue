<template>
  <IntroductionChapter layout="flip" eyebrow="Player Rating" title="So entsteht dein Tabellenplatz" lead="Fünf Werte, ein Rating. Tipp einen an.">
    <div class="rating">
      <div class="rating__bar" aria-hidden="true">
        <span
          v-for="factor in factors"
          :key="factor.key"
          :class="{ 'is-on': factor.key === chosen }"
          :style="{ flexGrow: factor.weight, background: factor.color }"
        />
      </div>
      <div class="rating__factors" role="group" aria-label="Teilwerte">
        <button
          v-for="factor in factors"
          :key="factor.key"
          type="button"
          class="rating__factor"
          :style="{ '--tone': factor.color }"
          :aria-pressed="factor.key === chosen"
          @click="pick(factor.key)"
        >
          <span class="rating__label">{{ factor.label }}</span>
          <span class="rating__weight">{{ germanNumber(factor.weight * 100) }} %</span>
        </button>
      </div>

      <div v-if="factor" class="rating__detail" :style="{ '--tone': factor.color }" aria-live="polite">
        <p>{{ factor.text }}</p>

        <dl v-if="factor.key === 'seasonPoints'" class="rating__points">
          <div v-for="(place, position) in places" :key="position">
            <dd :style="{ '--points': place.points }">{{ germanNumber(place.points, 2) }}</dd>
            <dt>{{ position + 1 }}. Platz</dt>
          </div>
        </dl>

        <div v-else-if="factor.key === 'averageCommanderMMR'" class="rating__tributes" aria-hidden="true">
          <span v-for="(tier, position) in tributes" :key="position"><IconsTierIcon :tier="tier" :size="44" /></span>
        </div>

        <div v-else-if="factor.key === 'winRate'" class="rating__wins">
          <span v-for="game in 8" :key="game" :class="{ 'is-won': [2, 5].includes(game) }" aria-hidden="true" />
          <b>2 Siege in 8 Spielen = 25 %</b>
        </div>

        <div v-else-if="factor.key === 'commanderMMRContext'" class="rating__diff">
          <label>Erwartet: Platz {{ expected }}<input v-model.number="expected" type="range" min="1" max="4" step="1" /></label>
          <label>Erreicht: Platz {{ reached }}<input v-model.number="reached" type="range" min="1" max="4" step="1" /></label>
          <b :class="{ 'is-up': diff > 0, 'is-down': diff < 0 }">{{ signed(diff) }}</b>
        </div>

        <div v-else-if="factor.key === 'commanderPoints'" class="rating__activity">
          <UIEmberBar :value="active ? 0.5 : 0" label="Aktivität" />
          <b>{{ germanNumber(goal / 2, 0) }} von {{ germanNumber(goal, 0) }} Spielen = halber Wert</b>
        </div>
      </div>
    </div>

    <!-- The five values as columns of light in their colours, each as wide as it weighs;
         the one on show burns brightest. -->
    <template #backdrop>
      <div class="aurora" :class="{ 'aurora--live': active }">
        <span
          v-for="(entry, position) in factors"
          :key="entry.key"
          class="aurora__beam"
          :class="{ 'is-on': entry.key === chosen }"
          :style="{ '--tone': entry.color, flexGrow: entry.weight, '--delay': `${position * -2.3}s` }"
        />
      </div>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { germanNumber, signed } from '~/utils/introduction'
import type { PlayerRatingWeights } from '~/utils/leagueSettings'
import { RATING_FACTOR_COLORS } from '~/utils/ratingFactorColors'

const props = defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const { settings } = useLeagueSettings()
const rating = computed(() => settings.value.playerRating)
const places = computed(() => settings.value.points[4] ?? [])
const goal = computed(() => rating.value.activityGamesForMax)

const count = computed(() => rating.value.topCommandersForAverageMmr)
const tributes = computed(() => ['diamond', 'platinum', 'gold', 'silver', 'silver', 'bronze'].slice(0, count.value))

// The factors the league counts, heaviest first. A factor weighing nothing is left out.
const factors = computed(() => {
  const { weights, minimumGamesForAverageCommanderMmr } = rating.value
  const all: Array<{ key: keyof PlayerRatingWeights, label: string, color: string, text: string }> = [
    { key: 'seasonPoints', label: 'Season Rating', color: RATING_FACTOR_COLORS.seasonPoints, text: 'Jeder Platz bringt Punkte. Es zählt dein Schnitt, jede Season gleich viel. Zu viert gibt es:' },
    { key: 'averageCommanderMMR', label: 'Commander-MMR', color: RATING_FACTOR_COLORS.averageCommanderMMR, text: `Die Bestwerte deiner ${count.value} besten Commander, jeder mit mindestens ${minimumGamesForAverageCommanderMmr} Spielen. Ein starkes Deck allein reicht also nicht.` },
    { key: 'winRate', label: 'Winrate', color: RATING_FACTOR_COLORS.winRate, text: 'Der Anteil deiner Spiele, die du gewinnst. Ein Unentschieden zählt nicht mit.' },
    { key: 'commanderMMRContext', label: 'Pod Diff', color: RATING_FACTOR_COLORS.commanderMMRContext, text: 'Aus der MMR am Tisch ergibt sich, welcher Platz von dir erwartet wird. Schneidest du besser ab, steigt dein Pod Diff. Probier’s aus:' },
    { key: 'commanderPoints', label: 'Aktivität', color: RATING_FACTOR_COLORS.activityPoints, text: 'Wer viel spielt, bekommt einen kleinen Bonus. Mehr als das Ziel musst du nicht schaffen.' },
  ]
  return all
    .map(factor => ({ ...factor, weight: weights[factor.key] }))
    .filter(factor => factor.weight > 0)
    .sort((a, b) => b.weight - a.weight)
})
const chosen = ref<keyof PlayerRatingWeights>(factors.value[0]?.key ?? 'seasonPoints')
const factor = computed(() => factors.value.find(entry => entry.key === chosen.value))

// Until the visitor taps one, the values take turns.
let tour: ReturnType<typeof setInterval> | undefined
let touched = false
function pick(key: keyof PlayerRatingWeights) {
  touched = true
  clearInterval(tour)
  chosen.value = key
}
onMounted(() => {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  watch(() => props.active, (active) => {
    clearInterval(tour)
    if (!active || touched || calm) return
    tour = setInterval(() => {
      const keys = factors.value.map(entry => entry.key)
      chosen.value = keys[(keys.indexOf(chosen.value) + 1) % keys.length]!
    }, 4200)
  }, { immediate: true })
})
onBeforeUnmount(() => clearInterval(tour))

const expected = ref(3)
const reached = ref(1)
const diff = computed(() => expected.value - reached.value)
</script>

<style lang="scss" scoped>
.rating {
  display: grid;
  gap: $spacing-2;

  &__bar {
    display: flex;
    gap: 3px;
    height: 14px;

    span {
      flex-basis: 0;
      opacity: 0.45;
      transition: opacity $transition-base, transform $transition-base;

      &.is-on {
        opacity: 1;
        transform: scaleY(1.35);
      }
    }
  }

  &__factors {
    display: grid;
    gap: 4px;
  }

  &__factor {
    display: flex;
    justify-content: space-between;
    align-items: center;
    min-height: clamp(36px, 5.4dvh, 42px);
    padding: 0 $spacing-3;
    border: 0;
    border-left: 4px solid var(--tone);
    background: rgba(10, 9, 8, 0.8);
    color: $color-text;
    font-size: $font-size-base;
    cursor: pointer;
    transition: background $transition-base;

    &[aria-pressed='true'] {
      background: color-mix(in srgb, var(--tone) 28%, #0a0908);
      font-weight: $font-weight-semibold;
    }
  }

  &__weight {
    font-variant-numeric: tabular-nums;
  }

  &__detail {
    display: grid;
    align-content: space-between;
    gap: $spacing-3;
    // The same height for every factor, so the buttons stay under the thumb.
    min-height: 11.6rem;
    padding: $spacing-3 $spacing-4;
    border-top: 2px solid var(--tone);
    background: rgba(10, 9, 8, 0.8);
    line-height: 1.38;

    b {
      font-weight: $font-weight-semibold;
    }
  }

  &__points {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    align-items: end;
    gap: 6px;
    text-align: center;

    dd {
      display: grid;
      align-items: start;
      height: calc(1.4rem + var(--points) * 1.7rem);
      padding-top: 2px;
      background: linear-gradient(180deg, var(--tone), color-mix(in srgb, var(--tone) 35%, #0a0908));
      color: #fff;
      font-weight: $font-weight-semibold;
    }

    dt {
      font-size: $font-size-xs;
      color: $color-text-muted;
    }
  }

  &__tributes {
    display: flex;
    justify-content: center;
    gap: $spacing-4;
  }

  &__wins {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 6px;

    span {
      height: 34px;
      border: 1px solid rgba($color-text, 0.2);

      &.is-won {
        border-color: var(--tone);
        background: var(--tone);
      }
    }

    b {
      grid-column: 1 / -1;
      text-align: center;
    }
  }

  &__diff {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 4rem;
    column-gap: $spacing-4;

    label {
      grid-column: 1;
      font-size: $font-size-sm;
    }

    input {
      display: block;
      width: 100%;
      height: 32px;
      accent-color: $color-accent;
    }

    b {
      grid-area: 1 / 2 / 3 / 3;
      align-self: center;
      font-family: $font-family-display;
      font-size: 2.6rem;
      text-align: center;

      &.is-up { color: $color-mmr; }
      &.is-down { color: $color-alert; }
    }
  }

  &__activity {
    display: grid;
    gap: $spacing-3;
    text-align: center;
  }
}

// Small phones: the same points, drawn flatter.
@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 660px) and (min-height: 481px) {
  .rating {
    &__detail {
      min-height: 10rem;
      padding: $spacing-2 $spacing-3;
      font-size: 0.88rem;
    }

    &__points dd {
      height: calc(1.3rem + var(--points) * 1.1rem);
    }
  }
}

// ── The beams behind ─────────────────────────────────────────────────────────

.aurora {
  position: absolute;
  inset: 0 -5%;
  display: flex;
  gap: 2vw;
  // Rising from the bottom, gone before the top.
  mask-image: linear-gradient(0deg, #000 10%, rgba(0, 0, 0, 0.5) 50%, transparent 85%);
}

.aurora__beam {
  position: relative;
  flex-basis: 0;
  // The light ones still get a visible sliver.
  min-width: 7vw;
  background: linear-gradient(0deg, color-mix(in srgb, var(--tone) 75%, transparent), transparent 85%);
  filter: blur(18px);
  opacity: 0.32;
  transform-origin: 50% 100%;
  transition: opacity 0.8s ease;
  animation: aurora-sway 9s ease-in-out var(--delay) infinite alternate paused;

  .aurora--live & {
    animation-play-state: running;
  }

  &.is-on {
    opacity: 0.85;
  }

  // A brighter band climbing each column.
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(0deg, transparent 0 40%, color-mix(in srgb, var(--tone) 60%, #fff) 50%, transparent 60% 100%);
    background-size: 100% 220%;
    opacity: 0.5;
    animation: aurora-climb 7s linear var(--delay) infinite paused;
  }

  .aurora--live &::after {
    animation-play-state: running;
  }
}

@keyframes aurora-climb {
  from { background-position: 0 0; }
  to { background-position: 0 -220%; }
}

@keyframes aurora-sway {
  0% { transform: scaleY(0.75) skewX(-4deg); }
  50% { transform: scaleY(1) skewX(3deg); }
  100% { transform: scaleY(0.85) skewX(-2deg); }
}

@media (prefers-reduced-motion: reduce) {
  .aurora__beam, .aurora__beam::after {
    animation: none;
  }
}
</style>
