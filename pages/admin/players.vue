<template>
  <UITopMenu />

  <div class="page page--admin-players">
    <div class="players-shell">
      <AdminNav />

      <header class="players-hero">
        <p class="players-hero__eyebrow">Admin Controls</p>
        <h1 class="players-hero__title">Players</h1>
        <p class="players-hero__subtitle">
          Login names never change. Reset a password to give a player a temporary one they must replace at their next sign-in;
          it is shown here once. The shared password from <code>playerLogins</code> keeps working alongside it.
          A dormant player is not part of the current league: their games and cards are kept, but they leave the standings,
          tables and player lists until you reactivate them. Exceptions let seasons with fewer than the minimum games,
          commanders with fewer games (as tributes) and missing colours count for one player.
        </p>
      </header>

      <p v-if="message" class="form-msg" :class="`form-msg--${message.tone}`" role="status">{{ message.text }}</p>

      <section class="players-card players-add" aria-labelledby="players-add-title">
        <h2 id="players-add-title" class="players-add__title">Add player</h2>
        <form class="players-add__form" @submit.prevent="addPlayer">
          <label class="players-add__field">
            <span class="players-add__label">Login name</span>
            <input
              v-model="newName"
              class="players-add__input"
              type="text"
              name="login-name"
              autocomplete="off"
              autocapitalize="words"
              spellcheck="false"
              maxlength="24"
              required
              :disabled="busy"
            >
          </label>
          <button type="submit" class="btn btn--primary" :disabled="busy || !newName.trim()">
            {{ busy && adding ? 'Adding…' : 'Add player' }}
          </button>
        </form>
        <p class="players-add__hint">
          The login name cannot be changed later. The new player gets a temporary password, shown once, and chooses their own at the first sign-in.
        </p>
      </section>

      <section class="players-card" aria-label="Player accounts">
        <p v-if="error" class="players-card__empty">Could not load the players. Reload the page to try again.</p>
        <p v-else-if="!players?.length" class="players-card__empty">No players yet.</p>

        <table v-else class="players-table">
          <thead>
            <tr>
              <th scope="col">Login name</th>
              <th scope="col">Display name</th>
              <th scope="col">League</th>
              <th scope="col">Password</th>
              <th scope="col"><span class="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="player in players" :key="player.name" :class="{ 'players-table__row--dormant': player.dormant }">
              <th scope="row" class="players-table__login">{{ player.name }}</th>
              <td>
                <span v-if="player.displayName" class="players-table__display">{{ player.displayName }}</span>
                <span v-else class="players-table__muted">—</span>
              </td>
              <td>
                <span v-if="player.dormant" class="chip" :title="player.dormantSince ? `Dormant since ${formatDate(player.dormantSince)}` : undefined">
                  Dormant
                </span>
                <span v-else class="chip chip--ok">Active</span>
              </td>
              <td>
                <span class="players-table__chips">
                  <span v-if="player.hasDatabasePassword" class="chip chip--ok">Own password</span>
                  <span v-if="player.hasSharedPassword" class="chip">Shared password</span>
                  <span v-if="player.mustChangePassword" class="chip chip--warn">Must change</span>
                  <span v-if="!player.hasDatabasePassword && !player.hasSharedPassword" class="chip chip--danger">No password</span>
                </span>
              </td>
              <td class="players-table__actions">
                <span class="players-table__buttons">
                  <button
                    v-if="player.displayName"
                    type="button"
                    class="btn btn--muted"
                    :disabled="busy"
                    @click="confirm = { kind: 'clear', player: player.name, displayName: player.displayName }"
                  >
                    Clear display name
                  </button>
                  <button
                    type="button"
                    class="btn btn--muted"
                    :disabled="busy"
                    @click="confirm = { kind: 'dormant', player: player.name, dormant: !player.dormant }"
                  >
                    {{ player.dormant ? 'Reactivate' : 'Set dormant' }}
                  </button>
                  <button
                    type="button"
                    class="btn btn--muted"
                    :disabled="busy"
                    :title="exceptionSummary(player.name) || 'Let seasons, commanders or colours count for this player'"
                    @click="exceptionsPlayer = player.name"
                  >
                    Set exceptions<template v-if="exceptionSummary(player.name)"> ✓</template>
                  </button>
                  <button type="button" class="btn btn--ghost" :disabled="busy" @click="confirm = { kind: 'reset', player: player.name }">
                    Reset password
                  </button>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>

    <AdminDialog
      id="admin-players-confirm"
      :open="Boolean(confirm)"
      eyebrow="Please confirm"
      :title="confirmTitle"
      @close="confirm = null"
    >
      <p v-if="confirm?.kind === 'reset'" class="admin-dialog__note">
        {{ confirm.player }} is signed out on every device and gets a temporary password, which you will see once.
        They have to choose a new password when they next sign in.
      </p>
      <p v-else-if="confirm?.kind === 'dormant' && confirm.dormant" class="admin-dialog__note">
        {{ confirm.player }} leaves the current league: they are no longer shown in the standings, tables and player lists,
        and cannot be picked for new games, trades or the shop. Their games, cards and purchases are kept,
        and you can reactivate them at any time.
      </p>
      <p v-else-if="confirm?.kind === 'dormant'" class="admin-dialog__note">
        {{ confirm.player }} rejoins the current league and is shown in the standings, tables and player lists again.
      </p>
      <p v-else-if="confirm" class="admin-dialog__note">
        “{{ confirm.displayName }}” is removed and {{ confirm.player }} is shown by their login name again. They can pick a new display name.
      </p>
      <template #actions>
        <button type="button" class="btn btn--muted" :disabled="busy" @click="confirm = null">Cancel</button>
        <button type="button" class="btn btn--primary" :disabled="busy" @click="runConfirmed">
          {{ busy ? 'Working…' : confirmAction }}
        </button>
      </template>
    </AdminDialog>

    <AdminPlayerExceptionsDialog :player="exceptionsPlayer" @close="exceptionsPlayer = null" @saved="onExceptionsSaved" />

    <AdminDialog
      id="admin-players-temporary"
      :open="Boolean(issued)"
      eyebrow="Shown once"
      :title="`Temporary password for ${issued?.player}`"
      @close="closeIssued"
    >
      <p class="admin-dialog__note">Pass it on privately. It is not stored in readable form and cannot be shown again.</p>
      <div class="temporary">
        <code class="temporary__value">{{ issued?.password }}</code>
        <button type="button" class="btn btn--muted" @click="copyIssued">{{ copied ? 'Copied ✓' : 'Copy' }}</button>
      </div>
      <template #actions>
        <button type="button" class="btn btn--primary" @click="closeIssued">Done</button>
      </template>
    </AdminDialog>
  </div>
</template>

<script setup lang="ts">
import { MAGIC_COLOR_NAMES, type MagicColor } from '~/utils/commanderColors'
import { ratingExceptionsFor } from '~/utils/leagueSettings'

type AdminPlayer = {
  name: string
  displayName: string
  dormant: boolean
  dormantSince: string | null
  hasDatabasePassword: boolean
  hasSharedPassword: boolean
  mustChangePassword: boolean
  passwordChangedAt: string | null
}
type Confirm =
  | { kind: 'reset', player: string }
  | { kind: 'clear', player: string, displayName: string }
  | { kind: 'dormant', player: string, dormant: boolean }

definePageMeta({ middleware: [] })
useHead({ title: 'Players · Admin' })

const { refreshSession, isAdmin } = useAuth()
await refreshSession()
if (!isAdmin.value) await navigateTo('/login')

const { data: players, error, refresh } = await useFetch<AdminPlayer[]>('/api/admin/players', { key: 'admin-players' })
const leagueState = useLeagueState()

const confirm = ref<Confirm | null>(null)
const issued = ref<{ player: string, password: string } | null>(null)
const busy = ref(false)
const copied = ref(false)
const message = ref<{ tone: 'success' | 'error', text: string } | null>(null)
const newName = ref('')
const adding = ref(false)
/** The player whose rating exceptions are open in the popup. */
const exceptionsPlayer = ref<string | null>(null)
const { settings: leagueSettings, init: initLeagueSettings } = useLeagueSettings()
await initLeagueSettings()

/** "Season 2 · 1 tribute · Blue", or '' without exceptions. */
function exceptionSummary(name: string) {
  const { seasons, commanders, colors } = ratingExceptionsFor(leagueSettings.value, name)
  return [
    seasons.length ? `Season ${seasons.join(', ')}` : '',
    commanders.length ? `${commanders.length} tribute${commanders.length === 1 ? '' : 's'}` : '',
    colors.map((color) => MAGIC_COLOR_NAMES[color as MagicColor]).join(', '),
  ].filter(Boolean).join(' · ')
}

function onExceptionsSaved(name: string) {
  exceptionsPlayer.value = null
  const summary = exceptionSummary(name)
  message.value = { tone: 'success', text: summary ? `Exceptions for ${name}: ${summary}.` : `${name} has no exceptions any more.` }
}

const confirmTitle = computed(() => {
  const action = confirm.value
  if (!action) return ''
  if (action.kind === 'reset') return `Reset ${action.player}'s password?`
  if (action.kind === 'dormant') return action.dormant ? `Set ${action.player} dormant?` : `Reactivate ${action.player}?`
  return `Clear ${action.player}'s display name?`
})

const confirmAction = computed(() => {
  const action = confirm.value
  if (action?.kind === 'reset') return 'Reset password'
  if (action?.kind === 'dormant') return action.dormant ? 'Set dormant' : 'Reactivate'
  return 'Clear display name'
})

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
}

function playerPath(name: string) {
  return `/api/admin/players/${encodeURIComponent(name)}`
}

async function addPlayer() {
  const name = newName.value.trim()
  if (!name || busy.value) return
  busy.value = true
  adding.value = true
  message.value = null
  try {
    const result = await $fetch<{ name: string, temporaryPassword: string }>('/api/admin/players', { method: 'POST', body: { name } })
    newName.value = ''
    issued.value = { player: result.name, password: result.temporaryPassword }
    copied.value = false
    await refresh()
  } catch (failure: any) {
    message.value = { tone: 'error', text: failure?.data?.statusMessage ?? 'That did not work. Try again.' }
    if (failure?.statusCode === 403 || failure?.statusCode === 401) {
      await refreshSession()
      if (!isAdmin.value) await navigateTo('/login')
    }
  } finally {
    busy.value = false
    adding.value = false
  }
}

async function runConfirmed() {
  const action = confirm.value
  if (!action) return
  busy.value = true
  message.value = null
  try {
    if (action.kind === 'reset') {
      const result = await $fetch<{ temporaryPassword: string }>(`${playerPath(action.player)}/reset-password`, { method: 'POST' })
      issued.value = { player: action.player, password: result.temporaryPassword }
      copied.value = false
    } else if (action.kind === 'dormant') {
      await $fetch(`${playerPath(action.player)}/dormant`, { method: 'PUT', body: { dormant: action.dormant } })
      // Standings and tables leave out dormant players: recompute them if this tab has them loaded.
      if (leagueState.loaded.value) void leagueState.refresh()
      message.value = {
        tone: 'success',
        text: action.dormant
          ? `${action.player} is dormant: kept with all their games, but no longer in the current league.`
          : `${action.player} is back in the current league.`,
      }
    } else {
      await $fetch(`${playerPath(action.player)}/display-name`, { method: 'DELETE' })
      usePlayerNames().setDisplayName(action.player, null)
      message.value = { tone: 'success', text: `${action.player} is shown by their login name again.` }
    }
    confirm.value = null
    await refresh()
  } catch (failure: any) {
    confirm.value = null
    message.value = { tone: 'error', text: failure?.data?.statusMessage ?? 'That did not work. Try again.' }
    if (failure?.statusCode === 403 || failure?.statusCode === 401) {
      await refreshSession()
      if (!isAdmin.value) await navigateTo('/login')
    }
  } finally {
    busy.value = false
  }
}

async function copyIssued() {
  if (!issued.value) return
  try {
    await navigator.clipboard.writeText(issued.value.password)
    copied.value = true
  } catch {
    message.value = { tone: 'error', text: 'Copying is blocked here: select the password and copy it by hand.' }
  }
}

function closeIssued() {
  // Forget it: it only ever lived in this dialog.
  if (issued.value) message.value = { tone: 'success', text: `${issued.value.player} must choose a new password at their next sign-in.` }
  issued.value = null
  copied.value = false
}
</script>

<style lang="scss" scoped>
.players-shell {
  max-width: 1100px;
  margin: 0 auto;
  padding: $spacing-6 $spacing-6 $spacing-12;
  display: flex;
  flex-direction: column;
  gap: $spacing-6;

  @media (max-width: 760px) {
    padding-inline: $spacing-3;
  }
}

.players-hero,
.players-card {
  background: rgba($color-bg-card, 0.58);
  backdrop-filter: blur(10px);
  box-shadow: $shadow-md;
}

.players-hero {
  padding: $spacing-6;
}

.players-hero__eyebrow {
  margin: 0 0 $spacing-2;
  font-size: 11px;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba($color-primary-light, 0.8);
}

.players-hero__title {
  margin: 0;
  color: $color-accent;
}

.players-hero__subtitle {
  max-width: 720px;
  margin: $spacing-2 0 0;
  color: $color-text-muted;
}

.players-card {
  padding: $spacing-4;
  overflow-x: auto;
}

.players-card__empty {
  color: $color-text-muted;
}

.players-add__title {
  margin: 0 0 $spacing-3;
  @include ui-label(0.78rem);
  color: $color-accent;
}

.players-add__form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: $spacing-3;
}

.players-add__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1 1 240px;
  max-width: 360px;
}

.players-add__label {
  font-size: $font-size-xs;
  font-weight: $font-weight-semibold;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: $color-text-muted;
}

.players-add__input {
  padding: 8px 12px;
  border: 1px solid $border-color-strong;
  border-radius: $border-radius-md;
  background: rgba(3, 3, 3, 0.6);
  color: $color-text;
  font: inherit;

  &:focus-visible {
    outline: none;
    border-color: $color-accent;
  }
}

.players-add__hint {
  margin: $spacing-3 0 0;
  font-size: $font-size-sm;
  color: $color-text-muted;
}

.players-table {
  width: 100%;
  border-collapse: collapse;

  th,
  td {
    padding: $spacing-3;
    border-bottom: 1px solid $border-color;
    text-align: left;
    vertical-align: middle;
  }

  thead th {
    font-size: $font-size-xs;
    font-weight: $font-weight-semibold;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: $color-text-muted;
  }

  &__login {
    font-family: $font-family-ui;
    font-weight: $font-weight-semibold;
  }

  &__display {
    color: $color-accent;
  }

  &__muted {
    color: $color-text-muted;
  }

  &__row--dormant &__login,
  &__row--dormant &__display {
    color: $color-text-muted;
  }

  &__chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  // As narrow as its buttons, all on one line: the other columns take the rest.
  &__actions {
    width: 1%;
    white-space: nowrap;
  }

  &__buttons {
    display: flex;
    justify-content: flex-end;
    gap: $spacing-2;
  }
}

.chip {
  padding: 2px 8px;
  border: 1px solid $border-color-strong;
  color: $color-text-muted;
  white-space: nowrap;
  @include ui-label(0.6rem);

  &--ok {
    border-color: rgba($color-success, 0.6);
    color: $color-success;
  }

  &--warn {
    border-color: rgba($color-warning, 0.7);
    color: $color-warning;
  }

  &--danger {
    border-color: rgba($color-danger, 0.7);
    color: #e06a5c;
  }
}

.temporary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: $spacing-3;
}

.temporary__value {
  padding: 10px $spacing-4;
  border: 1px solid rgba($color-accent, 0.6);
  background: rgba(3, 3, 3, 0.8);
  color: $color-accent-light;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 1.25rem;
  letter-spacing: 0.08em;
  user-select: all;
}

.btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8px 14px;
  border: 1px solid transparent;
  border-radius: $border-radius-md;
  font: inherit;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  white-space: nowrap;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast, border-color $transition-fast;
}

.btn--primary {
  background: $color-primary;
  border-color: rgba($color-primary-light, 0.4);
  color: $color-text;
}

.btn--muted {
  background: rgba($color-bg-elevated, 0.68);
  border-color: rgba($border-color, 0.75);
  color: $color-text-muted;
}

.btn--ghost {
  background: transparent;
  border-color: rgba($color-danger, 0.35);
  color: $color-danger;
}

.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.form-msg {
  padding: $spacing-3 $spacing-4;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
}

.form-msg--success {
  border: 1px solid rgba($color-success, 0.3);
  background: rgba($color-success, 0.12);
  color: $color-success;
}

.form-msg--error {
  border: 1px solid rgba($color-danger, 0.3);
  background: rgba($color-danger, 0.12);
  color: $color-danger;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
