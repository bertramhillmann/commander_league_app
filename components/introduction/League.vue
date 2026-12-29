<template>
  <IntroductionChapter
    layout="stack"
    eyebrow="Die Liga"
    title="Kräftemessen auf Augenhöhe"
    lead="Rangliste, Partien, Commander-Statistiken: alles live in der App. Das Format ist ausbalanciert und erprobt, ein ganzes Ligajahr lang auf Herz und Nieren getestet. Jetzt fehlt nur noch dein Commander."
  >
    <div class="league">
      <div class="league__tabs" role="tablist" aria-label="Ansichten der Liga-App">
        <button
          v-for="(view, key) in VIEWS"
          :id="`league-tab-${key}`"
          :key="key"
          type="button"
          role="tab"
          class="league__tab"
          :aria-selected="shown === key"
          :aria-controls="`league-view-${key}`"
          @click="pick(key)"
        >
          {{ view }}
          <span v-if="shown === key && cycling && active" class="league__timer" />
        </button>
      </div>

      <!-- Made-up players, real cards: what a league year looks like in the app. -->
      <div class="league__window">
        <Transition name="league-view" mode="out-in">
          <section v-if="shown === 'table'" id="league-view-table" key="table" class="league__view" role="tabpanel" aria-labelledby="league-tab-table">
            <table class="board">
              <thead>
                <tr><th>#</th><th>Spieler</th><th>Rating</th><th class="board__wide">Top-Commander</th><th class="board__wide">Partien</th></tr>
              </thead>
              <tbody>
                <tr v-for="(player, position) in DEMO_PLAYERS" :key="player.name" :class="{ 'board__first': position === 0 }">
                  <td class="board__rank">{{ position + 1 }}</td>
                  <td>
                    <span class="board__player">
                      <span class="board__face" :style="{ '--tone': player.tone }">{{ player.name[0] }}</span>
                      {{ player.name }}
                      <span class="board__trend" :class="player.trend > 0 ? 'is-up' : player.trend < 0 ? 'is-down' : ''">{{ player.trend > 0 ? `▲${player.trend}` : player.trend < 0 ? `▼${-player.trend}` : '–' }}</span>
                    </span>
                  </td>
                  <td><span class="board__rating"><IconsPlayerRatingIcon :size="18" />{{ germanNumber(player.rating, 0) }}</span></td>
                  <td class="board__wide">
                    <span class="board__commander">
                      <IconsTierIcon :tier="getCommanderTierFromMMR(player.topMmr)" :size="20" />
                      {{ DEMO_COMMANDERS[player.topCommander].name }}
                    </span>
                  </td>
                  <td class="board__wide board__games">{{ player.games }}</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section v-else-if="shown === 'games'" id="league-view-games" key="games" class="league__view league__games" role="tabpanel" aria-labelledby="league-tab-games">
            <article v-for="game in GAMES" :key="game.when" class="game">
              <header class="game__head">
                <strong>{{ game.when }}</strong>
                <span>{{ game.where }} · {{ game.duration }}</span>
              </header>
              <ol class="game__seats">
                <li v-for="(seat, position) in game.seats" :key="seat.player" :class="`game__seat--${position + 1}`">
                  <span class="game__place">{{ position + 1 }}</span>
                  <span class="game__art" :style="{ backgroundImage: `url(${JSON.stringify(DEMO_COMMANDERS[seat.commander].art)})` }" />
                  <span class="game__who">
                    <strong>{{ seat.player }}</strong>
                    <small>{{ DEMO_COMMANDERS[seat.commander].name }}</small>
                  </span>
                  <span class="game__delta" :class="seat.delta > 0 ? 'is-up' : 'is-down'">{{ signed(seat.delta) }}</span>
                </li>
              </ol>
            </article>
          </section>

          <section v-else id="league-view-commanders" key="commanders" class="league__view league__commanders" role="tabpanel" aria-labelledby="league-tab-commanders">
            <header class="league__player">
              <span class="board__face board__face--large" style="--tone: #8a3ffc">M</span>
              <span><small>Commander von</small><strong>Mira</strong></span>
              <span class="board__rating"><IconsPlayerRatingIcon :size="22" />{{ germanNumber(DEMO_PLAYERS[0]!.rating, 0) }}</span>
            </header>
            <IntroductionCommanderRow
              v-for="row in ROWS"
              :key="row.commander.name"
              v-bind="row"
              :tier="getCommanderTierFromMMR(row.mmr)"
              brief
            />
          </section>
        </Transition>
      </div>
    </div>
    <template #notes>
      <ul>
        <li><strong>Ausbalanciert.</strong> L‑Punkte für die Letzten, MMR nach Tischstärke: Wer hinten liegt, holt auf.</li>
        <li><strong>Erprobt.</strong> Regeln und Zahlen haben sich ein ganzes Ligajahr lang bewährt.</li>
        <li><strong>Alles offen.</strong> Jede Partie, jede Platzierung, jeder Commander ist für alle einsehbar.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { getCommanderTierFromMMR } from '~/composables/useCommanderMMR'
import { germanNumber, signed } from '~/utils/introduction'
import { DEMO_COMMANDERS, DEMO_PLAYERS, demoCurve } from '~/utils/introductionDemo'

const props = defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const VIEWS = { table: 'Rangliste', games: 'Partien', commanders: 'Commander' } as const
type View = keyof typeof VIEWS

const GAMES: Array<{ when: string, where: string, duration: string, seats: Array<{ player: string, commander: keyof typeof DEMO_COMMANDERS, delta: number }> }> = [
  {
    when: 'Sa, 14. Juni',
    where: 'Online-Tisch',
    duration: '1:42 h',
    seats: [
      { player: 'Mira', commander: 'niv', delta: 31 },
      { player: 'Selin', commander: 'teysa', delta: 9 },
      { player: 'Jonas', commander: 'gishath', delta: -14 },
      { player: 'Fynn', commander: 'yarok', delta: -22 },
    ],
  },
  {
    when: 'Do, 12. Juni',
    where: 'Paper',
    duration: '2:05 h',
    seats: [
      { player: 'Kaito', commander: 'kellan', delta: 38 },
      { player: 'Lea', commander: 'ghalta', delta: 6 },
      { player: 'Mira', commander: 'ellivere', delta: -11 },
      { player: 'Jonas', commander: 'gishath', delta: -19 },
    ],
  },
]

// Mira's two best commanders: one in Legend, one in Diamond, both counting for her rating.
const ROWS = [
  { commander: DEMO_COMMANDERS.niv, mmr: 2268, peak: 2304, curve: demoCurve(1500, 2268, 24, 7), tribute: true },
  { commander: DEMO_COMMANDERS.ellivere, mmr: 2041, peak: 2077, curve: demoCurve(1500, 2041, 20, 3), tribute: true },
]

const shown = ref<View>('table')
const cycling = ref(true)
let timer: ReturnType<typeof setInterval> | undefined
const ORDER = Object.keys(VIEWS) as View[]

function pick(view: View) {
  shown.value = view
  // Chosen by hand: it stays there.
  cycling.value = false
  clearInterval(timer)
}

onMounted(() => {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  watch(() => props.active, (active) => {
    clearInterval(timer)
    if (!active || calm || !cycling.value) return
    timer = setInterval(() => {
      shown.value = ORDER[(ORDER.indexOf(shown.value) + 1) % ORDER.length]!
    }, 6000)
  }, { immediate: true })
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<style lang="scss" scoped>
.league {
  display: grid;
  gap: 0;
}

.league__tabs {
  display: flex;
  gap: 2px;
}

.league__tab {
  position: relative;
  flex: 1;
  min-height: 42px;
  overflow: hidden;
  border: 1px solid rgba($color-accent, 0.25);
  border-bottom: 0;
  background: rgba(10, 9, 8, 0.8);
  color: $color-text-muted;
  @include ui-label(0.66rem);
  letter-spacing: 0.16em;
  cursor: pointer;
  transition: color $transition-base, background $transition-base;

  &[aria-selected='true'] {
    border-color: rgba($color-accent, 0.5);
    background: linear-gradient(180deg, rgba($color-primary, 0.5), rgba(10, 9, 8, 0.9));
    color: $color-accent-light;
  }
}

// How long until the next view: a gilt line filling along the tab's bottom.
.league__timer {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100%;
  height: 2px;
  background: $color-accent;
  transform-origin: left;
  animation: league-timer 6s linear;
}

.league__window {
  height: min(25rem, 42dvh);
  overflow: hidden;
  border: 1px solid rgba($color-accent, 0.3);
  background:
    radial-gradient(70% 60% at 50% 0%, rgba($color-primary-dark, 0.25), transparent 70%),
    rgba(5, 4, 4, 0.92);
  box-shadow: 0 1.5rem 3.5rem -1rem #000;
}

.league__view {
  height: 100%;
  padding: $spacing-3 $spacing-4;
  overflow: hidden;
}

// ── Leaderboard ──────────────────────────────────────────────────────────────

.board {
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;

  th {
    padding: 4px 8px 8px;
    border-bottom: 1px solid rgba($color-accent, 0.3);
    @include ui-label(0.6rem);
    color: $color-text-muted;
    text-align: left;
  }

  td {
    padding: 6px 8px;
    border-bottom: 1px solid $border-color;
    white-space: nowrap;
  }
}

.board__first {
  background: linear-gradient(90deg, rgba($color-accent, 0.14), transparent 70%);
}

.board__rank {
  width: 2rem;
  color: $color-accent;
  font-family: $font-family-display;
  font-weight: $font-weight-semibold;
}

.board__player,
.board__commander,
.board__rating {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
}

.board__face {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid color-mix(in srgb, var(--tone) 70%, transparent);
  background: radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--tone) 60%, transparent), #0a0908 80%);
  color: #f6eddc;
  font-family: $font-family-display;
  font-weight: $font-weight-semibold;

  &--large {
    width: 44px;
    height: 44px;
    font-size: 1.3rem;
  }
}

.board__trend {
  font-size: $font-size-xs;
  color: $color-text-muted;

  &.is-up { color: $color-mmr; }
  &.is-down { color: $color-alert; }
}

.board__rating {
  color: $color-accent-light;
  font-family: $font-family-display;
  font-weight: $font-weight-semibold;
}

.board__commander {
  max-width: 16rem;
  overflow: hidden;
  color: $color-text-muted;
  font-size: $font-size-sm;
  text-overflow: ellipsis;
}

.board__games {
  color: $color-text-muted;
}

// ── Games ────────────────────────────────────────────────────────────────────

.league__games {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-content: start;
  gap: $spacing-4;
}

.game {
  border: 1px solid $border-color;
  background: $color-bg-card;
}

.game__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: $spacing-2;
  padding: $spacing-2 $spacing-3;
  border-bottom: 1px solid rgba($color-accent, 0.25);

  strong {
    font-family: $font-family-display;
    font-weight: $font-weight-semibold;
  }

  span {
    color: $color-text-muted;
    font-size: $font-size-xs;
  }
}

.game__seats {
  display: grid;
  padding: 0;
  list-style: none;

  li {
    display: grid;
    grid-template-columns: 1.4rem 3.4rem minmax(0, 1fr) auto;
    align-items: center;
    gap: $spacing-2;
    padding: 5px $spacing-3;
    border-bottom: 1px solid $border-color;
  }
}

.game__seat--1 {
  background: linear-gradient(90deg, rgba($color-accent, 0.14), transparent 70%);

  .game__place {
    color: $color-accent;
  }
}

.game__place {
  color: $color-text-muted;
  font-family: $font-family-display;
  font-weight: $font-weight-semibold;
}

.game__art {
  height: 2.4rem;
  background: center 25% / cover;
  box-shadow: inset 0 0 0 1px rgba($color-accent, 0.25);
}

.game__who {
  display: grid;
  min-width: 0;

  strong {
    font-weight: $font-weight-semibold;
  }

  small {
    overflow: hidden;
    color: $color-text-muted;
    font-size: $font-size-xs;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.game__delta {
  font-family: $font-family-display;
  font-weight: $font-weight-semibold;
  font-variant-numeric: tabular-nums;

  &.is-up { color: $color-mmr; }
  &.is-down { color: $color-alert; }
}

// ── A player's commanders ────────────────────────────────────────────────────

.league__commanders {
  display: grid;
  align-content: start;
  gap: $spacing-3;
}

.league__player {
  display: flex;
  align-items: center;
  gap: $spacing-3;

  > span:nth-child(2) {
    display: grid;
    flex: 1;

    small {
      @include ui-label(0.58rem);
      color: $color-text-muted;
    }

    strong {
      font-family: $font-family-display;
      font-size: 1.3rem;
      line-height: 1.1;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
  }
}

.league-view-enter-active,
.league-view-leave-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}

.league-view-enter-from {
  opacity: 0;
  transform: translateX(1.5rem);
}

.league-view-leave-to {
  opacity: 0;
  transform: translateX(-1.5rem);
}

// Phones: fewer columns, one game, one commander.
@media (max-width: #{$breakpoint-lg - 1px}) {
  .league__window {
    height: 42dvh;
  }

  .league__view {
    padding: $spacing-2 $spacing-3;
  }

  .board__wide {
    display: none;
  }

  .board td {
    padding: 6px 4px;
  }

  .league__games {
    grid-template-columns: minmax(0, 1fr);

    .game:nth-child(n + 2) {
      display: none;
    }
  }

  .league__commanders :deep(.row:nth-of-type(n + 2)) {
    display: none;
  }
}

@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 700px) {
  .league__window {
    height: 40dvh;
  }

  .board tr:nth-child(n + 6) {
    display: none;
  }
}

@keyframes league-timer {
  from { transform: scaleX(0); }
}

@media (prefers-reduced-motion: reduce) {
  .league__timer {
    display: none;
  }
}
</style>
