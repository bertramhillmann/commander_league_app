<template>
  <IntroductionChapter layout="flip" eyebrow="Player Rating" title="So entsteht dein Rating" lead="Fünf Werte, ein Rating. Ein ausbalanciertes und durchgetestetes System, das jeden Spielstil belohnt.">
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

    <!-- The league table, blurred: one row, gold like yours on /players, climbs it place by place. -->
    <template #backdrop>
      <div class="standings" :class="{ 'standings--live': active }" aria-hidden="true">
        <div class="standings__table">
          <div class="standings__head">
            <span>#</span><span>Spieler</span><span /><span>Rating</span>
          </div>
          <div class="standings__rows" :style="{ '--rows': board.length }">
            <div
              v-for="row in board"
              :key="row.id"
              class="standings__row"
              :class="{ 'is-climber': row.id === CLIMBER, 'is-away': row.id === CLIMBER && away }"
              :style="{ '--pos': order.indexOf(row.id) }"
            >
              <span class="standings__rank">{{ order.indexOf(row.id) + 1 }}</span>
              <span class="standings__player"><i />{{ row.name }}</span>
              <span class="standings__bar" :style="{ width: `${barOf(row.id)}%` }">
                <i v-for="entry in factors" :key="entry.key" :style="{ flexGrow: entry.weight, background: entry.color }" />
              </span>
              <span class="standings__rating">{{ ratingOf(row.id) }}</span>
            </div>
          </div>
        </div>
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
    { key: 'seasonPoints', label: 'Season Rating', color: RATING_FACTOR_COLORS.seasonPoints, text: 'Jeder Platz bringt Punkte. Es zählt dein Schnitt über alle Seasons.' },
    { key: 'averageCommanderMMR', label: 'Commander-MMR', color: RATING_FACTOR_COLORS.averageCommanderMMR, text: `Deine ${count.value} stärksten Commander werden zu deinen Tributen, jeder mit mindestens ${minimumGamesForAverageCommanderMmr} Spielen. Ein starkes Deck allein reicht also nicht.` },
    { key: 'winRate', label: 'Winrate', color: RATING_FACTOR_COLORS.winRate, text: 'Gewinnen lohnt sich immer.' },
    { key: 'commanderMMRContext', label: 'Pod Diff', color: RATING_FACTOR_COLORS.commanderMMRContext, text: 'Aus der MMR am Tisch ergibt sich, welcher Platz du vorraussichtlich machst. Schneidest du besser ab als erwartet, steigt deine Pod Diff. Probier’s aus:' },
    { key: 'commanderPoints', label: 'Activity', color: RATING_FACTOR_COLORS.activityPoints, text: 'Vielspielen lohnt sich. Ein kleiner Boost für die, die die Liga am Leben erhalten!' },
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

// ── The table behind ─────────────────────────────────────────────────────────
// Made up: eleven players and you. You start last and overtake one at a time up to first,
// stay there a moment, then slip away and start again from the bottom.
const CLIMBER = 'you'
const RIVALS = [
  { id: 'a', name: 'Mareike', rating: 91 }, { id: 'b', name: 'Jonas', rating: 87 }, { id: 'c', name: 'Svenja', rating: 84 },
  { id: 'd', name: 'Kalle', rating: 80 }, { id: 'e', name: 'Ole', rating: 77 }, { id: 'f', name: 'Henrike', rating: 73 },
  { id: 'g', name: 'Timo', rating: 70 }, { id: 'h', name: 'Paula', rating: 66 }, { id: 'i', name: 'Bastian', rating: 61 },
  { id: 'k', name: 'Lennart', rating: 57 }, { id: 'l', name: 'Finja', rating: 52 },
]
const board = [...RIVALS, { id: CLIMBER, name: 'Du', rating: 0 }]
const RIVAL_RATING = new Map(RIVALS.map(row => [row.id, row.rating]))
const LOWEST = 46
const order = ref<string[]>([...RIVALS.map(row => row.id), CLIMBER])
/** Gone for the moment between reaching the top and starting at the bottom again. */
const away = ref(false)

// Yours lies between the players around you, so it keeps rising as you pass them.
function ratingOf(id: string) {
  if (id !== CLIMBER) return RIVAL_RATING.get(id)!
  const at = order.value.indexOf(CLIMBER)
  const above = RIVAL_RATING.get(order.value[at - 1] ?? '') ?? 97
  const below = RIVAL_RATING.get(order.value[at + 1] ?? '') ?? LOWEST
  return Math.round((above + below) / 2)
}
const barOf = (id: string) => 30 + (ratingOf(id) - 40) / 60 * 70

const STEP = 2600
const AT_TOP = 4200
let climbTimer: ReturnType<typeof setTimeout> | undefined
function climbStep() {
  const next = [...order.value]
  const at = next.indexOf(CLIMBER)
  if (at > 0) {
    [next[at - 1], next[at]] = [next[at]!, next[at - 1]!]
    order.value = next
    climbTimer = setTimeout(climbStep, at === 1 ? AT_TOP : STEP)
    return
  }
  // At the top: fade out, go back to the bottom unseen, fade in and climb again.
  away.value = true
  climbTimer = setTimeout(() => {
    order.value = [...RIVALS.map(row => row.id), CLIMBER]
    climbTimer = setTimeout(() => {
      away.value = false
      climbTimer = setTimeout(climbStep, STEP)
    }, 1400)
  }, 900)
}
onMounted(() => {
  // Without motion: halfway up, standing still.
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const rest = RIVALS.map(row => row.id)
    rest.splice(4, 0, CLIMBER)
    order.value = rest
    return
  }
  watch(() => props.active, (active) => {
    clearTimeout(climbTimer)
    if (active) climbTimer = setTimeout(climbStep, STEP)
  }, { immediate: true })
})
onBeforeUnmount(() => clearTimeout(climbTimer))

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

// ── The table behind ─────────────────────────────────────────────────────────

// Faint and out of focus, leaning back a little, fading out before every edge.
.standings {
  position: absolute;
  inset: 0;
  overflow: hidden;
  perspective: 1600px;
  mask-image: radial-gradient(ellipse 58% 52% at 50% 50%, #000 35%, transparent 90%);
}

.standings__table {
  --row-h: clamp(2.6rem, 6.2dvh, 3.5rem);
  position: absolute;
  top: 50%;
  left: 50%;
  width: min(68rem, 94vw);
  translate: -50% -50%;
  transform: rotateX(14deg);
  filter: blur(2.4px);
  opacity: 0.3;
}

// Wide screens: off to the title's side and turned towards the panel, its far edge on the
// left and its near edge rising on the right, the fade following it.
@media (min-width: $breakpoint-lg) {
  .standings {
    perspective-origin: 62% 50%;
    mask-image: radial-gradient(ellipse 50% 56% at 62% 50%, #000 40%, transparent 92%);
  }

  .standings__table {
    left: 62%;
    // Narrower, so the near edge with the ratings stays on screen.
    width: min(64rem, 70vw);
    transform: rotateY(-26deg) rotateX(6deg);
  }
}

.standings__head,
.standings__row {
  display: grid;
  grid-template-columns: 3.5rem minmax(0, 1.4fr) minmax(0, 2fr) 5rem;
  align-items: center;
  column-gap: $spacing-4;
  padding: 0 $spacing-4;
}

.standings__head {
  padding-block: $spacing-2;
  background: rgba(3, 3, 3, 0.7);
  color: $color-text-muted;
  @include ui-label(0.66rem);

  span:first-child { text-align: center; }
  span:last-child { text-align: right; }
}

.standings__rows {
  position: relative;
  height: calc(var(--rows) * var(--row-h));
}

.standings__row {
  position: absolute;
  inset: 0 0 auto;
  height: var(--row-h);
  border-bottom: 1px solid rgba($border-color, 0.7);
  background: rgba(8, 7, 6, 0.85);
  color: $color-text;
  transform: translateY(calc(var(--pos) * var(--row-h)));
  transition: transform 1.3s cubic-bezier(0.6, 0, 0.2, 1), opacity 0.8s ease;

  // Yours, as /players marks it: a gold wash and a gold edge, here with a glow, above the others it passes.
  &.is-climber {
    z-index: 1;
    background: linear-gradient(90deg, color-mix(in srgb, $color-accent 30%, #0a0908), color-mix(in srgb, $color-accent 8%, #0a0908));
    box-shadow: inset 3px 0 0 $color-accent, 0 0 2.5rem -0.5rem rgba($color-accent, 0.7);

    .standings__rank,
    .standings__rating { color: $color-accent-light; }
  }

  &.is-away {
    opacity: 0;
  }
}

.standings__rank {
  font-family: $font-family-display;
  font-size: 1.05rem;
  font-weight: $font-weight-semibold;
  font-variant-numeric: tabular-nums;
  text-align: center;
  color: $color-text-muted;
}

.standings__player {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;

  // The portrait, a diamond as on /players.
  i {
    flex: none;
    width: calc(var(--row-h) * 0.5);
    aspect-ratio: 1;
    border: 1px solid rgba($color-accent, 0.4);
    background: rgba($color-accent, 0.1);
    transform: rotate(45deg) scale(0.8);
  }
}

// The rating's five parts in their colours, as long as the rating is high.
.standings__bar {
  display: flex;
  gap: 2px;
  height: 6px;
  transition: width 1.3s cubic-bezier(0.6, 0, 0.2, 1);

  i { flex-basis: 0; }
}

.standings__rating {
  font-variant-numeric: tabular-nums;
  font-weight: $font-weight-semibold;
  text-align: right;
}

@media (prefers-reduced-motion: reduce) {
  .standings__row,
  .standings__bar {
    transition: none;
  }
}
</style>
