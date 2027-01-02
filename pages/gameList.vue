<script setup lang="ts">
import { leagueDayOf } from '~/utils/timeZone'
import { computeGamePoints } from '~/utils/placements'
import type { NuxtApp } from '#app'
import { isPaperGame, onlineGameLengthMs, type GameDocument, type PendingGameEntry } from '~/utils/gameTypes'
import { compareGamesForDisplay, type ProcessedGame, type ProcessedGamePlayer } from '~/composables/useLeagueState'
import { formatPlayerName } from '~/utils/playerNames'
import type { AppNotification } from '~/utils/realtime'

const { displayName } = usePlayerNames()

const { ensureSession, isAdmin, user } = useAuth()
await ensureSession()
const runtimeConfig = useRuntimeConfig()
const route = useRoute()
const highlightGameId = computed(() => (route.query.highlight as string) || null)

const { games, loading, loaded, error, init, refresh: refreshLeagueState, progress } = useLeagueState()

const selectedPlayer = ref<string | null>(null)
const selectedCommander = ref<string | null>(null)
const selectedGameId = ref<string | null>(null)
const adminToolsOpen = ref(false)
const randomExportCount = ref(35)
const exportBusy = ref(false)
const testActionBusy = ref(false)
const actionError = ref('')
const actionSuccess = ref('')

// Admin-only data. Stable keys + getCachedData reuse the last response when the
// page is revisited instead of downloading it again; edits call refresh explicitly.
const reuseCachedData = (key: string, nuxtApp: NuxtApp) => nuxtApp.payload.data[key] ?? nuxtApp.static.data[key]

// League games already hold every visible game; admins additionally see hidden ones.
const {
  data: hiddenGames,
  error: hiddenGamesError,
  refresh: refreshHiddenGames,
} = useFetch<GameDocument[]>('/api/games', {
  key: 'game-list:hidden-games',
  query: { hiddenOnly: '1' },
  default: () => [],
  immediate: isAdmin.value,
  lazy: true,
  getCachedData: reuseCachedData,
})

const {
  data: allPlayers,
} = useFetch<string[]>('/api/players', {
  key: 'game-list:all-players',
  default: () => [],
  immediate: isAdmin.value,
  lazy: true,
  getCachedData: reuseCachedData,
})

const {
  data: allCommanders,
} = useFetch<string[]>('/api/commanders', {
  key: 'game-list:all-commanders',
  default: () => [],
  immediate: isAdmin.value,
  lazy: true,
  getCachedData: reuseCachedData,
})

// ── Paper games: entered here, and waiting for an admin when a player entered them ──

const addGameOpen = ref(false)
const {
  data: pendingGames,
  refresh: refreshPendingGames,
} = useFetch<PendingGameEntry[]>('/api/games/pending', {
  key: 'game-list:pending',
  default: () => [],
  immediate: Boolean(user.value),
  lazy: true,
  server: false,
})

/** An admin's game counts at once; anyone else's joins the waiting ones. */
async function onGameEntered(result: { pending: boolean }) {
  addGameOpen.value = false
  await (result.pending ? refreshPendingGames() : onGameUpdated())
}

async function onPendingGameDecided(approved: boolean) {
  await Promise.all([refreshPendingGames(), approved ? onGameUpdated() : Promise.resolve(), dropDecidedMissives()])
}

/** The server marks an admin's missive as read once its game is decided: take it off the screen too. */
async function dropDecidedMissives() {
  if (!notifications.value.some((item) => item.type === 'game.submitted')) return
  const unread = await $fetch<AppNotification[]>('/api/notifications').catch(() => null)
  if (!unread) return
  const ids = new Set(unread.map((item) => item.id))
  notifications.value = notifications.value.filter((item) => item.type !== 'game.submitted' || ids.has(item.id))
}

// A missive about a paper game arrived while the page is open: show where things stand now.
const { notifications } = useRealtimeNotifications()
watch(() => notifications.value.filter((item) => item.type === 'game.submitted' || item.type === 'game.reviewed').length, (count, previous) => {
  if (count <= previous) return
  const approved = notifications.value.some((item) => item.type === 'game.reviewed' && /approved/i.test(item.title))
  void onPendingGameDecided(approved)
})

// Decided in the admin popup, over this page. It works the league out again itself.
const { decisions } = useAdminPopup()
watch(decisions, () => void onPendingGameDecided(false))

const displayGames = computed(() => {
  // League games are already sorted for display.
  if (!isAdmin.value || (hiddenGames.value ?? []).length === 0) return games.value

  return [...games.value, ...(hiddenGames.value ?? []).map(toProcessedGame)]
    .sort(compareGamesForDisplay)
})

// Editable source documents for the admin editor, looked up per card in O(1).
const adminRawGameById = computed(() => {
  const byId = new Map<string, GameDocument>()
  if (!isAdmin.value) return byId

  for (const game of games.value) byId.set(game.gameId, toGameDocument(game))
  for (const game of hiddenGames.value ?? []) byId.set(game.gameId, game)
  return byId
})

const playerNames = computed(() =>
  Array.from(
    new Set(
      displayGames.value.flatMap((game) => game.players.map((player) => formatPlayerName(player.name))),
    ),
  ).sort((a, b) => a.localeCompare(b)),
)

const selectedPlayerCommanders = computed(() => {
  if (!selectedPlayer.value) return []
  return Array.from(new Set(
    displayGames.value.flatMap((game) => game.players
      .filter((player) => formatPlayerName(player.name) === selectedPlayer.value)
      .map((player) => player.commander)),
  )).sort((a, b) => a.localeCompare(b))
})

watch(selectedPlayer, () => {
  selectedCommander.value = null
})

const filteredGames = computed(() => {
  if (!selectedPlayer.value) return displayGames.value
  return displayGames.value.filter((game) =>
    game.players.some((player) =>
      formatPlayerName(player.name) === selectedPlayer.value
      && (!selectedCommander.value || player.commander === selectedCommander.value),
    ),
  )
})

// Game cards are rendered in batches as the list scrolls, instead of mounting
// every card (with its images, tooltips and lookups) at once.
const RENDER_BATCH_SIZE = 30
const renderLimit = ref(RENDER_BATCH_SIZE)
const renderedGames = computed(() => filteredGames.value.slice(0, renderLimit.value))
const hasMoreGames = computed(() => renderLimit.value < filteredGames.value.length)
// The balloon at the very end: every game shown, no filter, 30 or more (the server checks again).
const balloonShown = computed(() => Boolean(user.value) && !pageLoading.value && !pageError.value
  && games.value.length >= 30 && filteredGames.value.length === games.value.length && !hasMoreGames.value)
const loadMoreSentinel = ref<HTMLElement | null>(null)

function renderMoreGames() {
  renderLimit.value += RENDER_BATCH_SIZE
}

watch([selectedPlayer, selectedCommander], () => {
  renderLimit.value = RENDER_BATCH_SIZE
})

// A linked game (?highlight=) must be rendered so it can be scrolled to.
watch([highlightGameId, filteredGames], () => {
  const index = filteredGames.value.findIndex((game) => game.gameId === highlightGameId.value)
  if (index >= renderLimit.value) renderLimit.value = index + RENDER_BATCH_SIZE
}, { immediate: true })

// The sentinel is re-created per batch, so a fresh observer reports it again
// when it is still on screen after the previous batch rendered.
watch(loadMoreSentinel, (element, _previous, onCleanup) => {
  if (!element || typeof IntersectionObserver === 'undefined') return
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) renderMoreGames()
  }, { rootMargin: '1200px 0px' })
  observer.observe(element)
  onCleanup(() => observer.disconnect())
})

// The rating impact opens in the side drawer for the game clicked last.
const selectedGame = computed(() =>
  filteredGames.value.find((game) => game.gameId === selectedGameId.value) ?? null,
)

const gameSidebarOpen = computed({
  get: () => selectedGame.value !== null,
  set: (open: boolean) => {
    if (!open) selectedGameId.value = null
  },
})

// Clicks on the card's own controls (edit, hide, comments, links, inputs) and
// anywhere in a card being edited do not open the drawer.
function openGameSidebar(gameId: string, event: MouseEvent) {
  const target = event.target as HTMLElement | null
  if (target?.closest('button, a, input, select, textarea, label, [role="button"], [contenteditable="true"], .game-card--editing')) return
  if (enterNightmare(gameId)) return
  selectedGameId.value = gameId
}

// NIGHTMARE WEAVER (composables/unlocks/useNightmare): at night, now and then one game shows Ashiok as its
// winner; clicking it brings the mist instead of the game.
const { nightmareGameId, misting, rollNightmare, enterNightmare } = useNightmare()

const pageError = computed(() =>
  error.value || (isAdmin.value ? hiddenGamesError.value?.message ?? null : null),
)

// Only the first league load shows the loader; revisiting the page renders
// straight from the already computed league state.
const pageLoading = computed(() => !pageError.value && (loading.value || !loaded.value))
// NIGHTMARE WEAVER: rolled once the list is there, among the games it shows first.
watch(() => [pageLoading.value, pageError.value] as const, ([isLoading, failed]) => {
  if (!isLoading && !failed) void rollNightmare(renderedGames.value.filter(game => !game.hidden).map(game => game.gameId))
}, { immediate: true })

const progressPercent = computed(() => {
  if (progress.value.total <= 0) return 8
  return Math.max(8, Math.min(100, Math.round((progress.value.current / progress.value.total) * 100)))
})

const progressLabel = computed(() => {
  if (progress.value.total <= 0) return 'Preparing league data...'
  return `${progress.value.current}/${progress.value.total} games computed`
})

const isTestEnvironment = computed(() => String(runtimeConfig.public.environment ?? '').toLowerCase() === 'test')

onMounted(() => {
  if (!loaded.value) {
    void init()
  }
})

watch(pageLoading, (isLoading) => {
  if (!isLoading && highlightGameId.value) {
    nextTick(() => {
      const el = document.getElementById(`game-${highlightGameId.value}`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }
}, { immediate: true })

// Entered, approved, declined or edited elsewhere: the websocket says so (league.changed).
// The games themselves reload through startLiveLeagueData (app.vue).
const { leagueRevision } = useRealtimeNotifications()
watch(() => leagueRevision.value['pending-games'], () => { if (user.value) void refreshPendingGames() })
watch(() => leagueRevision.value.games, () => { if (isAdmin.value) void refreshHiddenGames() })

async function onGameUpdated() {
  await Promise.all([
    refreshLeagueState(),
    isAdmin.value ? refreshHiddenGames() : Promise.resolve(),
  ])
}

async function exportGamesJson(mode: 'all' | 'random') {
  if (!isAdmin.value || exportBusy.value) return

  let sourceGames: GameDocument[]
  try {
    exportBusy.value = true
    // Full documents (including decklists) are only downloaded for the export.
    sourceGames = await $fetch<GameDocument[]>('/api/games', { query: { includeHidden: '1', includeDecklists: '1', allLeagues: '1' } })
  } catch {
    actionError.value = 'Failed to load games for export.'
    actionSuccess.value = ''
    return
  } finally {
    exportBusy.value = false
  }

  if (sourceGames.length === 0) {
    actionError.value = 'No games available to export.'
    actionSuccess.value = ''
    return
  }

  const amount = clampRandomExportCount(randomExportCount.value, sourceGames.length)
  const selectedGames = mode === 'random'
    ? sampleGames(sourceGames, amount)
    : sourceGames

  const payload = JSON.stringify(selectedGames, null, 2)
  const blob = new Blob([payload], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  const stamp = new Date().toISOString().slice(0, 10)
  const suffix = mode === 'random' ? `random-${selectedGames.length}` : `all-${selectedGames.length}`

  exportBusy.value = true
  actionError.value = ''
  actionSuccess.value = ''

  try {
    anchor.href = url
    anchor.download = `games-${suffix}-${stamp}.json`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    actionSuccess.value = mode === 'random'
      ? `Exported ${selectedGames.length} random games.`
      : `Exported all ${selectedGames.length} games.`
  } finally {
    URL.revokeObjectURL(url)
    exportBusy.value = false
  }
}

async function clearAllGames() {
  if (!isAdmin.value || !isTestEnvironment.value) return

  testActionBusy.value = true
  actionError.value = ''
  actionSuccess.value = ''

  try {
    const response = await $fetch<{ deletedCount: number }>('/api/games/test-clear', { method: 'POST' })
    await onGameUpdated()
    actionSuccess.value = `Cleared ${response.deletedCount} games.`
  } catch (error: any) {
    actionError.value = error?.data?.statusMessage ?? 'Failed to clear games.'
  } finally {
    testActionBusy.value = false
  }
}

async function addRandomGame() {
  if (!isAdmin.value || !isTestEnvironment.value) return

  testActionBusy.value = true
  actionError.value = ''
  actionSuccess.value = ''

  try {
    const response = await $fetch<{ gameId: string }>('/api/games/test-random', { method: 'POST' })
    await onGameUpdated()
    actionSuccess.value = `Added random game ${response.gameId}.`
  } catch (error: any) {
    actionError.value = error?.data?.statusMessage ?? 'Failed to add a random game.'
  } finally {
    testActionBusy.value = false
  }
}

function toProcessedGame(game: GameDocument): ProcessedGame {
  const normalizedPlayers = game.players.map((player) => ({
    ...player,
    name: formatPlayerName(player.name),
  }))
  const computedPlayers = computeGamePoints(normalizedPlayers) as ProcessedGamePlayer[]
  return {
    gameId: game.gameId,
    date: game.date,
    week: isoWeek(new Date(game.date)),
    hidden: Boolean(game.hidden),
    players: computedPlayers,
    paper: isPaperGame(game),
    ...(game.playStats ? { lengthMs: onlineGameLengthMs(game.playStats), turns: game.playStats.turns ?? null } : {}),
    ...(game.comments?.length ? { comments: game.comments } : {}),
  }
}

function toGameDocument(game: ProcessedGame): GameDocument {
  return {
    gameId: game.gameId,
    date: game.date,
    hidden: Boolean(game.hidden),
    players: game.players.map((player) => ({
      name: player.name,
      commander: player.commander,
      placement: player.placement,
      points: null,
      eliminations: player.eliminations ?? null,
      commanderCasts: player.commanderCasts ?? null,
      decklist: null,
    })),
  }
}

function isoWeek(date: Date) {
  // The calendar day the game counts for (German time), whatever the zone of the machine.
  const d = new Date(`${leagueDayOf(date)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7))
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
}

function clampRandomExportCount(value: number, max: number) {
  if (!Number.isFinite(value)) return 1
  return Math.max(1, Math.min(max, Math.round(value)))
}

function sampleGames<T>(items: T[], count: number) {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index--) {
    const target = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[target]] = [copy[target], copy[index]]
  }
  return copy.slice(0, count)
}
</script>

<template>
  <div class="page page--games">
    <div class="game-list__heading">
      <h1 class="game-list__title">Games</h1>

      <div v-if="!pageLoading && !pageError" class="game-list__filters" role="group" aria-label="Filter games">
        <label class="game-list__filter">
          <span class="game-list__filter-label">Player</span>
          <select v-model="selectedPlayer" class="game-list__select">
            <option :value="null">All players</option>
            <option v-for="name in playerNames" :key="name" :value="name">{{ displayName(name) }}</option>
          </select>
        </label>
        <label class="game-list__filter">
          <span class="game-list__filter-label">Commander</span>
          <select v-model="selectedCommander" class="game-list__select" :disabled="!selectedPlayer">
            <option :value="null">All commanders</option>
            <option
              v-for="commander in selectedPlayerCommanders"
              :key="commander"
              :value="commander"
            >{{ commander }}</option>
          </select>
        </label>
        <button v-if="user" type="button" class="game-list__tool-btn game-list__add" @click="addGameOpen = true">
          + Add paper game
        </button>
        <button
          v-if="isAdmin"
          type="button"
          class="game-list__admin-toggle"
          :class="{ 'game-list__admin-toggle--open': adminToolsOpen }"
          :aria-expanded="adminToolsOpen"
          aria-controls="game-list-admin-tools"
          aria-label="Admin tools"
          title="Admin tools"
          @click="adminToolsOpen = !adminToolsOpen"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
            <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
          </svg>
        </button>
      </div>
    </div>

    <div v-if="pageLoading" class="page-loader" aria-live="polite" aria-busy="true">
      <div class="page-loader__dots"><span /><span /><span /></div>
      <p class="page-loader__label">{{ progressLabel }}</p>
      <div class="page-loader__track">
        <div class="page-loader__fill" :style="{ width: `${progressPercent}%` }" />
      </div>
    </div>
    <div v-else-if="pageError" class="state-msg state-msg--error">Failed to load games.</div>

    <template v-else>
      <div v-if="isAdmin" v-show="adminToolsOpen" id="game-list-admin-tools" class="game-list__admin-tools">
        <span class="game-list__admin-label">Admin</span>
        <div class="game-list__tool-group">
          <button type="button" class="game-list__tool-btn" :disabled="exportBusy || displayGames.length === 0" @click="exportGamesJson('all')">
            Export all JSON
          </button>
          <span class="game-list__tool-divider" aria-hidden="true" />
          <label class="game-list__random-export">
            <span>Random</span>
            <input v-model.number="randomExportCount" type="number" min="1" :max="displayGames.length || 1" class="game-list__random-input" />
          </label>
          <button type="button" class="game-list__tool-btn" :disabled="exportBusy || displayGames.length === 0" @click="exportGamesJson('random')">
            Export random JSON
          </button>
        </div>

        <div v-if="isTestEnvironment" class="game-list__tool-group game-list__tool-group--danger">
          <button type="button" class="game-list__tool-btn" :disabled="testActionBusy" @click="addRandomGame">
            Add random game
          </button>
          <button type="button" class="game-list__tool-btn game-list__tool-btn--danger" :disabled="testActionBusy" @click="clearAllGames">
            Clear all games
          </button>
        </div>

        <p v-if="isTestEnvironment" class="game-list__test-note">
          Test mode is active (<code>environment=test</code>), so destructive tools are enabled.
        </p>
      </div>

      <p v-if="adminToolsOpen && actionSuccess" class="game-list__action-msg game-list__action-msg--success">{{ actionSuccess }}</p>
      <p v-if="adminToolsOpen && actionError" class="game-list__action-msg game-list__action-msg--error">{{ actionError }}</p>

      <GamesPendingGames v-if="pendingGames.length" :games="pendingGames" class="game-list__pending" @decided="onPendingGameDecided" />

      <div class="game-list__layout">
        <div class="game-list__grid">
          <div class="game-list__section-head">
            <h2 class="game-list__section-title">
              <span class="game-list__section-text">{{ selectedPlayer ? `${displayName(selectedPlayer)}${selectedCommander ? ` · ${selectedCommander}` : ''}` : 'All games' }}</span>
            </h2>
            <span class="game-list__count"><strong>{{ filteredGames.length }}</strong> {{ filteredGames.length === 1 ? 'game' : 'games' }}</span>
          </div>

          <p v-if="filteredGames.length === 0" class="state-msg">No games match this filter.</p>

          <div
            v-for="game in renderedGames"
            :key="game.gameId"
            :id="`game-${game.gameId}`"
            class="game-list__game-entry"
            :class="{ 'game-list__game-entry--selected': selectedGame?.gameId === game.gameId }"
            @click="openGameSidebar(game.gameId, $event)"
          >
            <GamesGame
              :game="game"
              :highlight-player="selectedPlayer"
              :highlight="highlightGameId === game.gameId"
              :nightmare="nightmareGameId === game.gameId"
              :admin-raw-game="isAdmin ? adminRawGameById.get(game.gameId) ?? null : null"
              :all-player-options="isAdmin ? (allPlayers ?? []) : []"
              :all-commander-options="isAdmin ? (allCommanders ?? []) : []"
              @updated="onGameUpdated"
            />
          </div>

          <div v-if="hasMoreGames" :key="renderLimit" ref="loadMoreSentinel" class="game-list__more">
            <button type="button" class="game-list__tool-btn" @click="renderMoreGames">
              Show more games ({{ filteredGames.length - renderedGames.length }} left)
            </button>
          </div>
        </div>
      </div>

      <Sidebar v-model="gameSidebarOpen" mode="game" :game="selectedGame" />
    </template>

    <GamesAddGamePopup v-if="user" :open="addGameOpen" @close="addGameOpen = false" @saved="onGameEntered" />
    <!-- WE ALL FLOAT DOWN HERE (server/utils/pennywise): only at the end of the whole list, 30 games or more. -->
    <GamesGameListBalloon v-if="balloonShown" />
    <UINightmareMist v-if="misting" />
  </div>
</template>

<style lang="scss" scoped>
// Gold metal strip along the top edge of a panel (same as dashboard / player page).
@mixin gilt-top-edge {
  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    z-index: 1;
    background: linear-gradient(90deg, transparent, rgba($color-accent, 0.75) 20%, $color-accent-light 50%, rgba($color-accent, 0.75) 80%, transparent);
    pointer-events: none;
  }
}

.game-list {
  // ── Page heading: eyebrow + title on the left, filters on the right ───────
  &__heading {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: $spacing-3 $spacing-4;
    margin-bottom: $spacing-6;
  }

  &__title {
    margin: 0;
    font-family: $font-family-display;
    font-size: clamp(1.5rem, 2.4vw, 2.1rem);
    font-weight: $font-weight-semibold;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: $color-accent;
    text-shadow: 0 2px 12px rgba(0, 0, 0, 0.9);

    &::before {
      content: 'Season 2027';
      display: block;
      margin-bottom: 4px;
      @include ui-label(0.68rem);
      letter-spacing: 0.3em;
      color: $color-text-muted;
      text-shadow: none;
    }
  }

  &__filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-3 $spacing-4;
  }

  &__filter {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
  }

  &__filter-label {
    @include ui-label(0.66rem);
    color: $color-text-muted;
  }

  &__select {
    appearance: none;
    min-width: 180px;
    max-width: 260px;
    padding: 6px 30px 6px 10px;
    border: 1px solid rgba($color-accent, 0.22);
    border-radius: 0;
    // Gilt chevron instead of the native arrow.
    background:
      linear-gradient(45deg, transparent 50%, $color-accent 50%) right 14px center / 5px 5px no-repeat,
      linear-gradient(135deg, $color-accent 50%, transparent 50%) right 9px center / 5px 5px no-repeat,
      rgba(5, 4, 4, 0.9);
    color: $color-text;
    font: inherit;
    font-size: $font-size-sm;
    text-overflow: ellipsis;
    cursor: pointer;
    transition: border-color $transition-fast;

    &:hover:not(:disabled),
    &:focus-visible {
      border-color: rgba($color-accent, 0.6);
    }

    &:focus-visible {
      outline: none;
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.45;
    }

    option {
      background: $color-bg-elevated;
      color: $color-text;
    }
  }

  // Gear button that opens the admin tool strip.
  &__admin-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    margin-left: auto;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 0;
    background: none;
    color: $color-text-muted;
    cursor: pointer;
    transition: color $transition-fast, border-color $transition-fast;

    &:hover,
    &:focus-visible {
      outline: none;
      color: $color-accent-light;
      border-color: rgba($color-accent, 0.6);
    }

    &--open {
      color: $color-accent;
      border-color: rgba($color-accent, 0.4);
    }
  }

  // ── Admin tool strip ──────────────────────────────────────────────────────
  &__admin-tools {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-3 $spacing-4;
    margin-bottom: $spacing-4;
    padding: $spacing-3 $spacing-4;
    background: #050404;
    box-shadow: $shadow-md;
    @include gilt-top-edge;
  }

  &__admin-label {
    @include ui-label(0.62rem);
    letter-spacing: 0.3em;
    color: $color-accent;
  }

  &__tool-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-2 $spacing-3;

    &--danger {
      margin-left: auto;
      padding-left: $spacing-4;
      border-left: 1px solid rgba($color-danger, 0.3);
    }
  }

  &__tool-divider {
    align-self: stretch;
    width: 1px;
    background: $border-color;
  }

  &__tool-btn {
    padding: 6px $spacing-3;
    border: 1px solid $border-color-strong;
    border-radius: 0;
    background: $color-bg-sunken;
    color: $color-text-muted;
    @include ui-label(0.66rem);
    cursor: pointer;
    transition: color $transition-fast, border-color $transition-fast, background $transition-fast;

    &:hover:not(:disabled) {
      color: $color-accent-light;
      border-color: $color-accent;
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    &--danger {
      border-color: rgba($color-danger, 0.55);
      color: #f18a8a;

      &:hover:not(:disabled) {
        color: #fff;
        border-color: $color-danger;
        background: rgba($color-danger, 0.2);
      }
    }
  }

  // The one action here that every player has: the red plate, not a quiet tool button.
  &__add {
    @include button-major(0.7rem, 0.14em);
    padding: 8px $spacing-4;
  }

  &__pending {
    margin-bottom: $spacing-6;
  }

  &__random-export {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
    @include ui-label(0.62rem);
    color: $color-text-muted;
  }

  &__random-input {
    appearance: none;
    width: 4.5rem;
    padding: 5px 8px;
    border: 1px solid rgba($color-accent, 0.22);
    border-radius: 0;
    background: rgba(5, 4, 4, 0.9);
    color: $color-text;
    font-family: $font-family-base;
    font-size: $font-size-sm;
    letter-spacing: normal;
    font-variant-numeric: tabular-nums;
    transition: border-color $transition-fast;

    &:focus-visible {
      outline: none;
      border-color: rgba($color-accent, 0.6);
    }
  }

  &__test-note {
    flex-basis: 100%;
    margin: 0;
    padding-top: $spacing-2;
    border-top: 1px solid rgba($border-color, 0.7);
    color: rgba($color-accent, 0.85);
    font-size: $font-size-xs;

    code {
      font-size: 0.95em;
      color: $color-accent-light;
    }
  }

  &__action-msg {
    margin: 0 0 $spacing-4;
    padding: $spacing-2 $spacing-3;
    background: #050404;
    font-size: $font-size-sm;
    font-weight: $font-weight-semibold;

    &--success {
      box-shadow: inset 3px 0 0 #72d6a2;
      color: #72d6a2;
    }

    &--error {
      box-shadow: inset 3px 0 0 $color-danger;
      color: #f18a8a;
    }
  }

  // ── Layout: game list (a game's rating impact opens in the side drawer) ──
  &__layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: flex-start;
    gap: $spacing-6;
  }

  &__grid {
    display: flex;
    flex-direction: column;
    gap: $spacing-3;
    min-width: 0;
  }

  // Section header: gold condensed label, a fading hairline, count on the right.
  &__section-head {
    display: flex;
    align-items: center;
    gap: $spacing-3 $spacing-4;
    margin-bottom: $spacing-1;
  }

  &__section-title {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    gap: $spacing-3;
    min-width: 0;
    margin: 0;
    @include ui-label(0.78rem);
    letter-spacing: 0.22em;
    color: $color-accent;
    white-space: nowrap;

    &::after {
      content: '';
      flex: 1;
      min-width: 2rem;
      height: 1px;
      background: linear-gradient(90deg, rgba($color-accent, 0.4), transparent);
    }
  }

  &__section-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__count {
    flex-shrink: 0;
    @include ui-label(0.66rem);
    color: $color-text-muted;

    strong {
      font-family: $font-family-display;
      font-size: 0.95rem;
      font-variant-numeric: tabular-nums;
      color: $color-accent;
    }
  }

  &__game-entry {
    position: relative;
    cursor: pointer;

    // Selected game: gilt frame drawn above the card.
    &::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 3;
      pointer-events: none;
      border: 1px solid transparent;
      transition: border-color $transition-fast, box-shadow $transition-fast;
    }

    &--selected::after {
      border-color: rgba($color-accent, 0.75);
      box-shadow: 0 0 22px -6px rgba($color-accent, 0.55), inset 3px 0 0 $color-accent;
    }
  }

  &__more {
    display: flex;
    justify-content: center;
    padding: $spacing-4 0;
  }
}

@media (max-width: 1100px) {
  .game-list {
    &__tool-group--danger {
      margin-left: 0;
    }
  }
}

@media (max-width: $breakpoint-sm) {
  .game-list {
    &__filters,
    &__filter {
      width: 100%;
    }

    &__filter-label {
      min-width: 5.5rem;
    }

    &__select {
      flex: 1;
      min-width: 0;
      max-width: none;
    }

    &__tool-group--danger {
      padding-left: 0;
      border-left: 0;
    }
  }
}

.state-msg {
  color: $color-text-muted;
  padding: $spacing-8;
  text-align: center;

  &--error {
    color: $color-danger;
  }
}
</style>
