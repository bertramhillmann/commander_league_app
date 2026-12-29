<template>
  <!-- Rating exceptions of one player (utils/leagueSettings: PlayerRatingExceptions). Framed popup, like the trade dialog. -->
  <Teleport to="body">
    <Transition name="exceptions-dialog">
      <div v-if="player" class="exceptions-dialog" @mousedown.self="close">
        <section
          ref="panel"
          class="exceptions-dialog__panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exceptions-dialog-title"
          tabindex="-1"
        >
          <span class="exceptions-dialog__corner exceptions-dialog__corner--tl" aria-hidden="true" />
          <span class="exceptions-dialog__corner exceptions-dialog__corner--tr" aria-hidden="true" />
          <span class="exceptions-dialog__corner exceptions-dialog__corner--bl" aria-hidden="true" />
          <span class="exceptions-dialog__corner exceptions-dialog__corner--br" aria-hidden="true" />

          <button type="button" class="exceptions-dialog__close" aria-label="Close" @click="close">×</button>

          <div class="exceptions-dialog__scroll">
            <header class="exceptions-dialog__head">
              <p class="exceptions-dialog__eyebrow">Rating exceptions</p>
              <h2 id="exceptions-dialog-title" class="exceptions-dialog__title">{{ displayName(player) }}</h2>
              <p class="exceptions-dialog__status">
                What counts for {{ displayName(player) }} although the rules would not let it. Everything else stays as the rules say.
              </p>
            </header>

            <section class="exceptions-dialog__section" aria-labelledby="exceptions-seasons">
              <h3 id="exceptions-seasons" class="exceptions-dialog__section-title">Seasons</h3>
              <p class="exceptions-dialog__help">
                A ticked season counts with {{ displayName(player) }}'s average points although they played fewer than
                {{ SEASON_MINIMUM_GAMES }} games in it, instead of 0. Without any game in it, it is left out.
              </p>
              <p v-if="!seasons.length" class="exceptions-dialog__empty">No seasons are set up (admin page “Dates”).</p>
              <ul v-else class="exceptions-dialog__options">
                <li v-for="season in seasons" :key="season.number">
                  <label class="exceptions-dialog__option">
                    <input v-model="draft.seasons" type="checkbox" :value="season.number" :disabled="saving" />
                    <span class="exceptions-dialog__option-name">{{ season.label }}</span>
                    <span class="exceptions-dialog__option-meta">{{ season.range }} · {{ season.games }} game{{ season.games === 1 ? '' : 's' }}</span>
                  </label>
                </li>
              </ul>
            </section>

            <section class="exceptions-dialog__section" aria-labelledby="exceptions-commanders">
              <h3 id="exceptions-commanders" class="exceptions-dialog__section-title">Tributes</h3>
              <p class="exceptions-dialog__help">
                A ticked commander counts as a tribute, and for the five colours, although it has fewer than
                {{ minimumGames }} games. Commanders with enough games count anyway.
              </p>
              <p v-if="!commanders.length" class="exceptions-dialog__empty">{{ displayName(player) }} has not played a commander yet.</p>
              <ul v-else class="exceptions-dialog__options">
                <li v-for="commander in commanders" :key="commander.name">
                  <label class="exceptions-dialog__option" :class="{ 'exceptions-dialog__option--done': commander.games >= minimumGames }">
                    <input
                      v-model="draft.commanders"
                      type="checkbox"
                      :value="commander.name"
                      :disabled="saving || (commander.games >= minimumGames && !draft.commanders.includes(commander.name))"
                    />
                    <span class="exceptions-dialog__option-name">{{ commander.name }}</span>
                    <span class="exceptions-dialog__option-meta">
                      {{ commander.games }}/{{ minimumGames }} games<template v-if="commander.games >= minimumGames"> · counts anyway</template>
                    </span>
                  </label>
                </li>
              </ul>
            </section>

            <section class="exceptions-dialog__section" aria-labelledby="exceptions-colors">
              <h3 id="exceptions-colors" class="exceptions-dialog__section-title">Colours</h3>
              <p class="exceptions-dialog__help">
                A ticked colour counts as covered although none of {{ displayName(player) }}'s counted commanders has it,
                so it costs no tribute at the league's end.
              </p>
              <ul class="exceptions-dialog__colors">
                <li v-for="color in MAGIC_COLORS" :key="color">
                  <label class="exceptions-dialog__color" :class="{ 'exceptions-dialog__color--on': draft.colors.includes(color) }">
                    <input v-model="draft.colors" type="checkbox" :value="color" :disabled="saving" class="visually-hidden" />
                    <img :src="manaSymbolUrl(color)" alt="" class="exceptions-dialog__symbol" draggable="false" />
                    <span>{{ MAGIC_COLOR_NAMES[color] }}</span>
                  </label>
                </li>
              </ul>
            </section>

            <footer class="exceptions-dialog__actions">
              <p class="exceptions-dialog__hint">The standings change for everyone as soon as you save.</p>
              <div class="exceptions-dialog__buttons">
                <button type="button" class="exceptions-dialog__button exceptions-dialog__button--quiet" :disabled="saving" @click="clearAll">
                  Clear all
                </button>
                <button type="button" class="exceptions-dialog__button" :disabled="saving" @click="close">Cancel</button>
                <button type="button" class="exceptions-dialog__button exceptions-dialog__button--primary" :disabled="saving || !changed" @click="save">
                  {{ saving ? 'Saving…' : 'Save exceptions' }}
                </button>
              </div>
            </footer>
            <p v-if="error" class="exceptions-dialog__error" role="alert">{{ error }}</p>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { manaSymbolUrl } from '~/utils/cardpool'
import { MAGIC_COLOR_NAMES, MAGIC_COLORS } from '~/utils/commanderColors'
import {
  buildLeagueSeasonRanges,
  hasActiveSeasons,
  normalizeRatingExceptions,
  ratingExceptionsFor,
  SEASON_MINIMUM_GAMES,
  type PlayerRatingExceptions,
} from '~/utils/leagueSettings'

const props = defineProps<{
  /** The player whose exceptions are edited; null closes the popup. */
  player: string | null
}>()

const emit = defineEmits<{ close: [], saved: [player: string] }>()

const { settings, refresh: refreshSettings } = useLeagueSettings()
const leagueState = useLeagueState()
const { displayName } = usePlayerNames()
const { question } = useConfirmDialog()

const panel = ref<HTMLElement | null>(null)
const saving = ref(false)
const error = ref('')
const draft = reactive<PlayerRatingExceptions>({ seasons: [], commanders: [], colors: [] })
const stored = ref<PlayerRatingExceptions>({ seasons: [], commanders: [], colors: [] })

const minimumGames = computed(() => Math.max(1, settings.value.playerRating.minimumGamesForAverageCommanderMmr))

/** The player's games by time, for the season counts. */
const playerGames = computed(() => {
  const name = props.player
  if (!name) return []
  const key = normalizeDeckIdentityKey(name)
  const recordsKey = Object.keys(leagueState.gameRecords.value).find((playerName) => normalizeDeckIdentityKey(playerName) === key)
  const records = recordsKey ? Object.values(leagueState.gameRecords.value[recordsKey] ?? {}) : []
  const dates = new Map(leagueState.games.value.map((game) => [game.gameId, new Date(game.date).getTime()]))
  return records.map((record) => ({ commander: record.commander, time: dates.get(record.gameId) ?? Number.NaN }))
})

const seasons = computed(() => {
  if (!hasActiveSeasons(settings.value.seasons)) return []
  return buildLeagueSeasonRanges(settings.value.seasons).map((season) => ({
    number: season.index + 1,
    label: season.label,
    range: `${germanDay(season.startDate)} – ${germanDay(season.endDate)}`,
    games: playerGames.value.filter((game) => game.time >= season.startMs && game.time <= season.endMs).length,
  }))
})

/** The commanders the player played, most games first; excepted ones are kept even without games. */
const commanders = computed(() => {
  const games = new Map<string, number>()
  for (const game of playerGames.value) games.set(game.commander, (games.get(game.commander) ?? 0) + 1)
  for (const name of stored.value.commanders) {
    if (![...games.keys()].some((known) => normalizeDeckIdentityKey(known) === normalizeDeckIdentityKey(name))) games.set(name, 0)
  }
  return [...games.entries()]
    .map(([name, count]) => ({ name, games: count }))
    .sort((left, right) => right.games - left.games || left.name.localeCompare(right.name))
})

const changed = computed(() =>
  JSON.stringify(normalizeRatingExceptions(draft)) !== JSON.stringify(normalizeRatingExceptions(stored.value)))

watch(() => props.player, (name) => {
  error.value = ''
  if (!name) return
  const current = ratingExceptionsFor(settings.value, name)
  stored.value = { seasons: [...current.seasons], commanders: [...current.commanders], colors: [...current.colors] }
  Object.assign(draft, { seasons: [...current.seasons], commanders: [...current.commanders], colors: [...current.colors] })
  // The league (games and commanders) is only computed on pages that need it.
  void leagueState.init()
  void nextTick(() => panel.value?.focus())
}, { immediate: true })

useScrollLock(() => Boolean(props.player))

function close() {
  if (!saving.value) emit('close')
}

function clearAll() {
  Object.assign(draft, { seasons: [], commanders: [], colors: [] })
}

async function save() {
  const name = props.player
  if (!name || saving.value) return
  saving.value = true
  error.value = ''
  try {
    await $fetch(`/api/admin/players/${encodeURIComponent(name)}/exceptions`, {
      method: 'PUT',
      body: normalizeRatingExceptions(draft),
    })
    await refreshSettings()
    // The ratings read the exceptions from the settings: work the league out again.
    if (leagueState.loaded.value) void leagueState.refresh()
    emit('saved', name)
  } catch (failure: any) {
    error.value = failure?.data?.statusMessage ?? 'The exceptions could not be saved. Try again.'
  } finally {
    saving.value = false
  }
}

function germanDay(day: string) {
  return day.split('-').reverse().join('.')
}

function onKeydown(event: KeyboardEvent) {
  // A question asked over the popup takes Escape itself.
  if (event.key === 'Escape' && props.player && !question.value) close()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<style lang="scss" scoped>
// ── Frame (as components/trades/TradeDialog.vue) ─────────────────────────────

.exceptions-dialog {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: grid;
  place-items: center;
  padding: $spacing-6;
  overflow-y: auto;
  background:
    radial-gradient(80% 60% at 50% 0%, rgba($color-primary-dark, 0.35), transparent 70%),
    rgba(3, 3, 3, 0.82);
}

.exceptions-dialog__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(100%, 720px);
  max-height: calc(100vh - #{$spacing-6 * 2});
  border: 1px solid rgba($color-accent, 0.28);
  background:
    radial-gradient(120% 50% at 50% 0%, rgba($color-accent, 0.07), transparent 60%),
    linear-gradient(180deg, #14110e, #0a0908 40%);
  box-shadow:
    0 2rem 5rem rgba(0, 0, 0, 0.7),
    inset 0 0 0 4px rgba(10, 9, 8, 0.9),
    inset 0 0 0 5px rgba($color-accent, 0.12);
  outline: none;
}

.exceptions-dialog__scroll {
  min-height: 0;
  margin: 36px 14px 36px 0;
  overflow-y: auto;
  padding: 0 calc(#{$spacing-8} - 14px) 0 $spacing-8;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

.exceptions-dialog__corner {
  position: absolute;
  width: 22px;
  height: 22px;
  border-color: rgba($color-accent, 0.65);
  border-style: solid;
  border-width: 0;
  pointer-events: none;
  z-index: 2;

  &--tl { top: 8px; left: 8px; border-top-width: 1px; border-left-width: 1px; }
  &--tr { top: 8px; right: 8px; border-top-width: 1px; border-right-width: 1px; }
  &--bl { bottom: 8px; left: 8px; border-bottom-width: 1px; border-left-width: 1px; }
  &--br { bottom: 8px; right: 8px; border-bottom-width: 1px; border-right-width: 1px; }
}

.exceptions-dialog__close {
  position: absolute;
  top: $spacing-3;
  right: $spacing-4;
  z-index: 1;
  width: 34px;
  height: 34px;
  border: 1px solid transparent;
  background: transparent;
  color: $color-text-muted;
  font-size: 1.5rem;
  line-height: 1;
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible {
    color: $color-accent;
    border-color: rgba($color-accent, 0.4);
  }
}

// ── Head ─────────────────────────────────────────────────────────────────────

.exceptions-dialog__head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  margin-bottom: $spacing-6;
  text-align: center;
}

.exceptions-dialog__eyebrow {
  @include ui-label;
  letter-spacing: 0.2em;
  color: $color-accent;
}

.exceptions-dialog__title {
  margin-top: $spacing-2;
  font-family: $font-family-ornament;
  font-size: $font-size-3xl;
  font-weight: $font-weight-normal;
  color: $color-text;
  letter-spacing: 0.03em;
}

.exceptions-dialog__status {
  max-width: 34rem;
  font-size: $font-size-sm;
  color: $color-text-muted;
}

// ── Sections ─────────────────────────────────────────────────────────────────

.exceptions-dialog__section {
  margin-top: $spacing-6;
}

.exceptions-dialog__section-title {
  @include ui-label;
  letter-spacing: 0.15em;
  color: $color-accent;
}

.exceptions-dialog__help,
.exceptions-dialog__empty {
  margin-top: $spacing-2;
  font-size: $font-size-sm;
  color: $color-text-muted;
}

.exceptions-dialog__options {
  display: grid;
  gap: $spacing-1;
  margin-top: $spacing-3;
  padding: 0;
  list-style: none;
}

.exceptions-dialog__option {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: $spacing-3;
  padding: $spacing-2 $spacing-3;
  border: 1px solid rgba($border-color, 0.6);
  border-radius: $border-radius-md;
  background: rgba($color-bg-elevated, 0.4);
  cursor: pointer;

  &:hover {
    border-color: rgba($color-accent, 0.35);
  }

  &--done {
    opacity: 0.6;
  }

  input {
    accent-color: $color-accent;
  }
}

.exceptions-dialog__option-name {
  overflow: hidden;
  color: $color-text;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.exceptions-dialog__option-meta {
  font-size: $font-size-xs;
  color: $color-text-muted;
  white-space: nowrap;
}

.exceptions-dialog__colors {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
  margin-top: $spacing-3;
  padding: 0;
  list-style: none;
}

.exceptions-dialog__color {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  padding: $spacing-2 $spacing-3;
  border: 1px solid rgba($border-color, 0.6);
  border-radius: $border-radius-md;
  color: $color-text-muted;
  font-size: $font-size-sm;
  cursor: pointer;
  transition: border-color $transition-fast, color $transition-fast, background $transition-fast;

  &:hover,
  &:focus-within {
    border-color: rgba($color-accent, 0.4);
  }

  &--on {
    border-color: rgba($color-accent, 0.7);
    background: rgba($color-accent, 0.1);
    color: $color-text;
  }
}

.exceptions-dialog__symbol {
  width: 18px;
  height: 18px;
}

// ── Footer ───────────────────────────────────────────────────────────────────

.exceptions-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3 $spacing-6;
  margin-top: $spacing-8;
  padding-top: $spacing-4;
  border-top: 1px solid $border-color;
}

.exceptions-dialog__hint {
  flex: 1 1 220px;
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.exceptions-dialog__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
}

.exceptions-dialog__button {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 9px 18px;
  border: 1px solid rgba($border-color, 0.8);
  border-radius: $border-radius-md;
  background: rgba($color-bg-elevated, 0.7);
  color: $color-text-muted;
  font: inherit;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast, border-color $transition-fast;

  &:hover:not(:disabled),
  &:focus-visible {
    color: $color-text;
    border-color: rgba($color-accent, 0.4);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &--primary {
    padding: 11px 22px;
    @include button-major;
  }

  &--quiet {
    background: transparent;
    border-color: rgba($border-color, 0.6);
  }
}

.exceptions-dialog__error {
  margin-top: $spacing-3;
  font-size: $font-size-sm;
  color: #e0605a;
}

// ── Motion ───────────────────────────────────────────────────────────────────

.exceptions-dialog-enter-active,
.exceptions-dialog-leave-active {
  transition: opacity 180ms ease;

  .exceptions-dialog__panel {
    transition: transform 220ms ease;
  }
}

.exceptions-dialog-enter-from,
.exceptions-dialog-leave-to {
  opacity: 0;

  .exceptions-dialog__panel {
    transform: translateY(12px) scale(0.985);
  }
}

@media (prefers-reduced-motion: reduce) {
  .exceptions-dialog-enter-active .exceptions-dialog__panel,
  .exceptions-dialog-leave-active .exceptions-dialog__panel {
    transition: none;
  }
}

// ── Phones: full screen ──────────────────────────────────────────────────────

@media (max-width: $breakpoint-md) {
  .exceptions-dialog {
    padding: 0;
    place-items: stretch;
  }

  .exceptions-dialog__panel {
    width: 100%;
    max-height: 100vh;
    min-height: 100vh;
  }

  .exceptions-dialog__scroll {
    padding: 0 $spacing-2 0 $spacing-4;
  }
}
</style>
