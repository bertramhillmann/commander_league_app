<template>
  <form class="game-form" @submit.prevent="submitGame">
    <div class="game-form__start">
      <label class="form-field form-field--date">
        <span class="form-label">Date</span>
        <input v-model="gameDate" type="date" class="form-input" required />
      </label>
      <label class="form-field form-field--date">
        <span class="form-label">Started</span>
        <input v-model="gameTime" type="time" class="form-input" required />
      </label>
      <p class="game-form__hint">{{ startHint }}</p>
    </div>

    <div class="players-grid">
      <div v-for="(player, index) in players" :key="player.id" class="player-card" role="group" :aria-label="`Player ${index + 1}`">
        <div class="commander-art">
          <img v-if="player.imageUrl" :src="player.imageUrl" alt="" class="commander-art__img" />
          <div v-else class="commander-art__placeholder" aria-hidden="true"><span>⚔</span></div>
        </div>

        <div class="player-card__body">
          <div class="player-card__header">
            <span class="player-card__title">Player {{ index + 1 }}</span>
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              :disabled="players.length <= MIN_RECORDED_PLAYERS"
              @click="removePlayer(player.id)"
            >
              Remove
            </button>
          </div>

          <div class="player-card__fields">
            <div class="form-field form-field--wide">
              <label class="form-label" :for="`${formId}-name-${player.id}`">Player</label>
              <div class="autocomplete-wrap">
                <input
                  :id="`${formId}-name-${player.id}`"
                  v-model="player.name"
                  type="text"
                  class="form-input"
                  placeholder="Name"
                  autocomplete="off"
                  required
                  @input="openSuggest('name', player.id)"
                  @focus="openSuggest('name', player.id)"
                  @blur="closeSuggest"
                />
                <ul v-if="isSuggesting('name', player.id) && playerSuggestions(player).length" class="suggest-list">
                  <li
                    v-for="name in playerSuggestions(player)"
                    :key="name"
                    class="suggest-item"
                    @mousedown.prevent="selectPlayer(player, name)"
                  >{{ name }}</li>
                </ul>
              </div>
            </div>

            <div class="form-field form-field--wide">
              <label class="form-label" :for="`${formId}-commander-${player.id}`">
                Commander
                <span v-if="player.checking" class="commander-status">checking…</span>
                <span v-else-if="player.valid === true" class="commander-status commander-status--ok">✓</span>
                <span v-else-if="player.valid === false" class="commander-status commander-status--err">not found</span>
              </label>
              <div class="autocomplete-wrap">
                <input
                  :id="`${formId}-commander-${player.id}`"
                  v-model="player.commander"
                  type="text"
                  class="form-input"
                  :class="{ 'form-input--valid': player.valid === true, 'form-input--invalid': player.valid === false }"
                  placeholder="e.g. Atraxa, Praetors' Voice"
                  autocomplete="off"
                  required
                  @input="onCommanderInput(player)"
                  @focus="openSuggest('commander', player.id)"
                  @blur="closeSuggest"
                />
                <ul v-if="isSuggesting('commander', player.id) && commanderSuggestions(player).length" class="suggest-list">
                  <li
                    v-for="name in commanderSuggestions(player)"
                    :key="name"
                    class="suggest-item"
                    @mousedown.prevent="selectCommander(player, name)"
                  >{{ name }}</li>
                </ul>
              </div>
            </div>

            <label class="form-field">
              <span class="form-label">Place</span>
              <input v-model.number="player.placement" type="number" class="form-input" min="1" :max="players.length" required />
            </label>
            <label class="form-field form-field--by">
              <span class="form-label">Eliminated by</span>
              <select v-model="player.eliminatedBy" class="form-input">
                <option :value="null">Nobody / unknown</option>
                <option v-for="other in players.filter((entry) => entry.id !== player.id)" :key="other.id" :value="other.id">
                  {{ other.name.trim() || `Player ${players.indexOf(other) + 1}` }}
                </option>
              </select>
            </label>
            <label class="form-field" title="How often this player cast their commander">
              <span class="form-label">Casts</span>
              <input v-model.number="player.commanderCasts" type="number" class="form-input" min="0" max="99" placeholder="?" />
            </label>
          </div>
        </div>
      </div>
    </div>

    <GamesGameCommentField v-model="comment" :players="namedPlayers" :cards="commanderNames" :disabled="submitting" />

    <p v-if="errorMsg" class="form-msg form-msg--error" role="alert">{{ errorMsg }}</p>
    <p v-if="successMsg" class="form-msg form-msg--success" role="status">{{ successMsg }}</p>

    <div class="form-actions">
      <button type="button" class="btn btn--secondary" :disabled="players.length >= MAX_RECORDED_PLAYERS" @click="addPlayer">+ Add player</button>
      <button type="submit" class="btn btn--primary" :disabled="submitting">
        {{ submitting ? 'Saving…' : isAdmin ? 'Save game' : 'Send for approval' }}
      </button>
      <p v-if="!isAdmin" class="game-form__hint">An admin approves the game before it counts.</p>
    </div>
  </form>
</template>

<script setup lang="ts">
import { fetchCardByName, getCardImageUrl } from '~/services/scryfallService'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { activeSeasonRanges, formatDay } from '~/utils/leagueTimeline'
import { MAX_RECORDED_PLAYERS, MIN_RECORDED_PLAYERS } from '~/utils/play'
import { formatPlayerName } from '~/utils/playerNames'
import { leagueMoment, leagueTimeOf, leagueToday } from '~/utils/timeZone'

/**
 * Enters a paper game: the admin page "Create Game" and the popup on the game list.
 * An admin's game counts at once, anyone else's waits for approval.
 */
const props = withDefaults(defineProps<{
  /** Shown once a game is saved, for a page that keeps the form open. */
  successMessage?: string
}>(), { successMessage: '' })

const emit = defineEmits<{ saved: [result: { pending: boolean }] }>()

const { isAdmin } = useAuth()
const { displayName } = usePlayerNames()
const { gameRecords } = useLeagueState()
const { toStoredComment } = useGameComments()
const formId = useId()

const { data: allPlayers } = useFetch<string[]>('/api/players', { key: 'game-form:players', default: () => [], lazy: true })
const { data: allCommanders } = useFetch<string[]>('/api/commanders', { key: 'game-form:commanders', default: () => [], lazy: true })

// ── When ────────────────────────────────────────────────────────────────────
// A game is dated by when it started, in German time: one begun before midnight counts
// for that day, even when it is entered after midnight.

const { settings: leagueSettings } = useLeagueSettings()
const gameDate = ref(leagueToday())
const gameTime = ref(leagueTimeOf(Date.now()))

const startHint = computed(() => {
  const start = leagueMoment(gameDate.value, gameTime.value || '00:00')
  if (!Number.isFinite(start)) return ''
  const day = formatDay(gameDate.value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const season = activeSeasonRanges(leagueSettings.value).find((range) => start >= range.startMs && start <= range.endMs)
  return `Counts for ${day}${season ? ` · ${season.label}` : ''} (German time)`
})

// ── Players ─────────────────────────────────────────────────────────────────

interface PlayerRow {
  id: number
  /** As typed or picked: the name the player shows, or their internal one. */
  name: string
  commander: string
  placement: number
  /** The row of the player who eliminated this one. */
  eliminatedBy: number | null
  /** An emptied number field gives ''. */
  commanderCasts: number | null | ''
  checking: boolean
  valid: boolean | null
  imageUrl: string | null
}

let nextRowId = 1
function newRow(placement: number): PlayerRow {
  return { id: nextRowId++, name: '', commander: '', placement, eliminatedBy: null, commanderCasts: null, checking: false, valid: null, imageUrl: null }
}
const emptyRows = () => [1, 2, 3, 4].map(newRow)

const players = ref<PlayerRow[]>(emptyRows())
const comment = ref('')

function addPlayer() {
  players.value.push(newRow(players.value.length + 1))
}

function removePlayer(id: number) {
  players.value = players.value.filter((player) => player.id !== id)
  for (const player of players.value) if (player.eliminatedBy === id) player.eliminatedBy = null
}

/** Internal names by every spelling a player goes by; the internal name wins. */
const internalNames = computed(() => {
  const names = new Map<string, string>()
  for (const name of allPlayers.value) names.set(normalizeDeckIdentityKey(displayName(name)), name)
  for (const name of allPlayers.value) names.set(normalizeDeckIdentityKey(name), name)
  return names
})
const internalNameOf = (typed: string) => internalNames.value.get(normalizeDeckIdentityKey(typed)) ?? typed.trim()

const namedPlayers = computed(() => players.value.map((player) => internalNameOf(player.name)).filter(Boolean))
const commanderNames = computed(() => players.value.map((player) => player.commander.trim()).filter(Boolean))

// ── Suggestions ─────────────────────────────────────────────────────────────

const suggesting = ref<{ field: 'name' | 'commander', id: number } | null>(null)
const isSuggesting = (field: 'name' | 'commander', id: number) => suggesting.value?.field === field && suggesting.value.id === id

function openSuggest(field: 'name' | 'commander', id: number) {
  suggesting.value = { field, id }
}
function closeSuggest() {
  suggesting.value = null
}

function playerSuggestions(player: PlayerRow) {
  const query = player.name.trim().toLowerCase()
  const taken = new Set(players.value.filter((other) => other.id !== player.id).map((other) => normalizeDeckIdentityKey(internalNameOf(other.name))))
  return allPlayers.value
    .filter((name) => !taken.has(normalizeDeckIdentityKey(name)))
    .filter((name) => !query || name.toLowerCase().includes(query) || displayName(name).toLowerCase().includes(query))
    .map((name) => displayName(name))
}

function selectPlayer(player: PlayerRow, name: string) {
  player.name = name
  closeSuggest()
}

/** The commanders each player has played, by player key. */
const commandersByPlayer = computed(() => new Map(Object.entries(gameRecords.value).map(([name, records]) => [
  normalizeDeckIdentityKey(name),
  [...new Set(Object.values(records).map((record) => record.commander.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
])))

/** The player's own commanders first, then everyone else's once something is typed. */
function commanderSuggestions(player: PlayerRow) {
  const query = player.commander.trim().toLowerCase()
  const own = commandersByPlayer.value.get(normalizeDeckIdentityKey(internalNameOf(player.name))) ?? []
  const all = query || !own.length ? [...own, ...allCommanders.value] : own
  return [...new Set(all)].filter((name) => name.toLowerCase().includes(query)).slice(0, 30)
}

function selectCommander(player: PlayerRow, name: string) {
  player.commander = name
  closeSuggest()
  void checkCommander(player)
}

// ── Commander check: the card must exist ────────────────────────────────────

const checkTimers = new Map<number, ReturnType<typeof setTimeout>>()
onBeforeUnmount(() => checkTimers.forEach((timer) => clearTimeout(timer)))

function onCommanderInput(player: PlayerRow) {
  openSuggest('commander', player.id)
  Object.assign(player, { checking: false, valid: null, imageUrl: null })
  clearTimeout(checkTimers.get(player.id))
  if (player.commander.trim()) checkTimers.set(player.id, setTimeout(() => void checkCommander(player), 700))
}

async function checkCommander(player: PlayerRow) {
  clearTimeout(checkTimers.get(player.id))
  const name = player.commander.trim()
  if (!name) return
  Object.assign(player, { checking: true, valid: null, imageUrl: null })
  const card = await fetchCardByName(name).catch(() => null)
  // Typed on meanwhile: a newer check answers for that.
  if (player.commander.trim() !== name) return
  Object.assign(player, { checking: false, valid: Boolean(card), imageUrl: card ? getCardImageUrl(card, 'art_crop') : null })
}

// ── Saving ──────────────────────────────────────────────────────────────────

const submitting = ref(false)
const errorMsg = ref('')
const successMsg = ref('')

/** Something is filled in: closing the form would lose it. */
const dirty = computed(() => Boolean(comment.value.trim()) || players.value.some((player) => player.name.trim() || player.commander.trim()))
defineExpose({ dirty })

function reset() {
  gameDate.value = leagueToday()
  gameTime.value = leagueTimeOf(Date.now())
  players.value = emptyRows()
  comment.value = ''
}

async function submitGame() {
  if (submitting.value) return
  submitting.value = true
  errorMsg.value = ''
  successMsg.value = ''
  const nameOfRow = new Map(players.value.map((player) => [player.id, formatPlayerName(internalNameOf(player.name))]))

  try {
    const result = await $fetch<{ pending: boolean }>('/api/games', {
      method: 'POST',
      body: {
        date: gameDate.value,
        time: gameTime.value,
        players: players.value.map((player) => ({
          name: nameOfRow.get(player.id),
          commander: player.commander.trim(),
          placement: player.placement,
          eliminations: null,
          eliminatedBy: player.eliminatedBy === null ? null : nameOfRow.get(player.eliminatedBy) ?? null,
          commanderCasts: player.commanderCasts === '' ? null : player.commanderCasts,
        })),
        comment: toStoredComment(comment.value, namedPlayers.value),
      },
    })
    reset()
    successMsg.value = props.successMessage
    emit('saved', { pending: Boolean(result.pending) })
  } catch (error: any) {
    errorMsg.value = error?.data?.statusMessage ?? 'Failed to save the game.'
  } finally {
    submitting.value = false
  }
}
</script>

<style lang="scss" scoped>
.game-form {
  display: flex;
  flex-direction: column;
  gap: $spacing-6;
  text-align: left;
}

.game-form__start {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: $spacing-3 $spacing-4;
}

.game-form__hint {
  margin: 0;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.players-grid {
  display: grid;
  // Two columns where there is room, never more.
  grid-template-columns: repeat(auto-fit, minmax(min(100%, max(21rem, calc(50% - #{$spacing-4}))), 1fr));
  gap: $spacing-4;
}

.player-card {
  position: relative;
  display: flex;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 1px solid rgba($border-color, 0.5);
  background: rgba($color-bg-card, 0.5);
  transition: border-color $transition-fast;

  &:hover { border-color: rgba($color-accent, 0.3); }

  // Its suggestion lists lie over the cards below.
  &:focus-within {
    z-index: 10;
    border-color: rgba($color-accent, 0.45);
  }

  &__body {
    flex: 1;
    min-width: 0;
    padding: $spacing-3 $spacing-4 $spacing-4;
  }

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: $spacing-2;
  }

  &__title {
    padding: 0;
    @include ui-label(0.7rem);
    color: $color-accent;
  }

  &__fields {
    display: grid;
    grid-template-columns: 4rem minmax(0, 1fr) 4rem;
    gap: $spacing-3;
  }
}

.commander-art {
  flex: 0 0 104px;
  overflow: hidden;
  border-right: 1px solid rgba($border-color, 0.4);
  background: #111;

  &__img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
  }

  &__placeholder {
    display: grid;
    place-items: center;
    height: 100%;
    background: repeating-linear-gradient(135deg, rgba($color-bg-elevated, 0.3) 0 2px, transparent 2px 12px);

    span {
      font-size: 1.8rem;
      opacity: 0.15;
    }
  }
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: $spacing-1;
  min-width: 0;

  &--wide { grid-column: 1 / -1; }
}

.form-label {
  color: $color-text-muted;
  font-size: $font-size-xs;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  white-space: nowrap;
}

.form-input {
  width: 100%;
  min-width: 0;
  padding: 7px 9px;
  border: 1px solid rgba($border-color, 0.75);
  border-radius: $border-radius-md;
  background: $color-bg-sunken;
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;
  transition: border-color $transition-fast;

  &:focus {
    outline: none;
    border-color: rgba($color-accent, 0.55);
  }

  &--valid { border-color: rgba($color-success, 0.65); }
  &--invalid { border-color: rgba($color-danger, 0.65); }

  option { background: $color-bg-elevated; }

  .form-field--date & { width: auto; }
}

.autocomplete-wrap {
  position: relative;
}

.suggest-list {
  position: absolute;
  top: calc(100% + 2px);
  right: 0;
  left: 0;
  z-index: 50;
  max-height: 160px;
  margin: 0;
  padding: $spacing-1 0;
  overflow-y: auto;
  border: 1px solid rgba($color-accent, 0.3);
  background: $color-bg-elevated;
  box-shadow: $shadow-md;
  list-style: none;
}

.suggest-item {
  padding: 6px 10px;
  color: $color-text-muted;
  font-size: $font-size-sm;
  cursor: var(--cursor-pointer, pointer);

  &:hover {
    background: rgba($color-accent, 0.12);
    color: $color-text;
  }
}

.commander-status {
  margin-left: 4px;
  letter-spacing: 0;
  text-transform: none;

  &--ok { color: $color-success; }
  &--err { color: $color-danger; }
}

.form-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-3;
}

.btn {
  display: inline-flex;
  align-items: center;
  padding: 9px 18px;
  border: 1px solid;
  border-radius: $border-radius-md;
  background: transparent;
  font: inherit;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  cursor: var(--cursor-pointer, pointer);
  transition: background $transition-fast, border-color $transition-fast, color $transition-fast;

  &:disabled {
    opacity: 0.45;
    cursor: var(--cursor-disabled, not-allowed);
  }

  &--primary {
    @include button-major(0.74rem, 0.12em);
  }

  &--secondary {
    border-color: rgba($border-color, 0.8);
    background: rgba($color-bg-elevated, 0.7);
    color: $color-text-muted;

    &:hover:not(:disabled) {
      border-color: rgba($color-accent, 0.4);
      color: $color-text;
    }
  }

  &--ghost {
    border-color: rgba($color-danger, 0.4);
    color: $color-danger;

    &:hover:not(:disabled) { background: rgba($color-danger, 0.1); }
  }

  &--sm {
    padding: 3px 9px;
    font-size: $font-size-xs;
  }
}

.form-msg {
  margin: 0;
  padding: $spacing-3 $spacing-4;
  border: 1px solid;
  border-radius: $border-radius-md;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;

  &--success {
    border-color: rgba($color-success, 0.3);
    background: rgba($color-success, 0.12);
    color: $color-success;
  }

  &--error {
    border-color: rgba($color-danger, 0.3);
    background: rgba($color-danger, 0.12);
    color: $color-danger;
  }
}

@media (max-width: $breakpoint-sm) {
  .commander-art { display: none; }
}
</style>
