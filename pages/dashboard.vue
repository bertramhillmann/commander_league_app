<template>
  <!-- For now the dashboard is the player roster; the full standings, Looster
       table and league charts live on /statistics. Before the first games there
       are no standings yet: the dashboard lists every player's starting set. -->
  <div class="page page--dashboard">
    <UIParallaxSparks />
    <UIOrnateHeading
      class="dashboard-heading"
      tag="h1"
      eyebrow="Season 2027"
      title="Limited Commander League"
      :subtitle="preseason
        ? 'Before the first games: every player and the booster display they start with.'
        : `${standings.length} players competing. Do you have what it takes to stop Franz this year?`"
    />

    <template v-if="preseason">
      <UIMaritLageIce v-if="iceShown" @gone="iceGone = true" />
      <DatesLeagueProgress v-else link />
    </template>
    <section v-if="preseason" class="starting-sets" aria-labelledby="starting-sets-title">
      <header class="starting-sets__head">
        <div>
          <p class="starting-sets__eyebrow">{{ firstSeasonLabel }}</p>
          <h2 id="starting-sets-title" class="starting-sets__title">Starting sets</h2>
          <p class="starting-sets__intro">
            Every player opens one booster display to start the league. Scan its boosters one by one: the last one completes your starting set.
            The standings take over once the first games are played.
          </p>
        </div>
        <button
          v-if="canScanInitialSet"
          type="button"
          class="starting-sets__scan"
          :disabled="cameraRequesting"
          @click="scanInitialSet"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10H4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
            <circle cx="12" cy="13.2" r="3.4" fill="none" stroke="currentColor" stroke-width="1.5" />
          </svg>
          {{ cameraRequesting ? 'Asking for camera…' : 'Initial Booster Display' }}
        </button>
      </header>

      <p v-if="cameraProblem" class="starting-sets__note starting-sets__note--error" role="alert">{{ cameraProblem }}</p>
      <p v-if="actionError" class="starting-sets__note starting-sets__note--error" role="alert">{{ actionError }}</p>
      <p v-if="pending && !sets" class="starting-sets__note">Opening the ledger…</p>

      <ul v-else class="starting-sets__grid">
        <li
          v-for="entry in sortedSets"
          :key="entry.playerName"
          class="starting-set"
          :class="{
            'starting-set--self': isSelf(entry.playerName),
            'starting-set--empty': !entry.cards,
            'starting-set--final': entry.finalized,
          }"
        >
          <NuxtLink class="starting-set__player" :to="playerRoute(entry.playerName)">
            <PlayersPlayerPortrait :name="entry.playerName" :size="48" />
            <span class="starting-set__name">{{ displayName(entry.playerName) }}</span>
          </NuxtLink>

          <div class="starting-set__set">
            <img
              v-if="entry.set"
              class="starting-set__icon"
              :src="`https://svgs.scryfall.io/sets/${entry.set}.svg`"
              alt=""
              @error="($event.target as HTMLImageElement).style.visibility = 'hidden'"
            />
            <span class="starting-set__set-text">
              <strong>{{ entry.setName || (entry.set ? entry.set.toUpperCase() : 'No starting set yet') }}</strong>
              <small>
                <template v-if="entry.boosters">{{ entry.boostersAdded ?? 0 }}/{{ entry.boosters }} boosters · </template>{{ entry.cards }}<template v-if="entry.expectedCards">/{{ entry.expectedCards }}</template> card{{ entry.cards === 1 ? '' : 's' }}<template v-if="entry.set && entry.setName"> · {{ entry.set.toUpperCase() }}</template>
              </small>
            </span>
          </div>

          <div class="starting-set__foot">
            <span class="starting-set__state">{{ entry.finalized ? 'Finalized' : entry.cards ? 'Scanning…' : 'Waiting' }}</span>
            <NuxtLink
              v-if="entry.cards"
              class="starting-set__link"
              :to="{ path: playerRoute(entry.playerName), query: { tab: 'cardpool' } }"
            >
              Cardpool →
            </NuxtLink>
            <button
              v-if="isSelf(entry.playerName) && entry.cards && !entry.finalized && !entry.boosters"
              type="button"
              class="starting-set__action"
              :disabled="busy"
              @click="finalize(entry.playerName)"
            >
              Finalize
            </button>
            <button
              v-else-if="isAdmin && entry.finalized"
              type="button"
              class="starting-set__action starting-set__action--quiet"
              :disabled="busy"
              title="Lets the player add more cards as their starting set"
              @click="finalize(entry.playerName, true)"
            >
              Reopen
            </button>
          </div>
        </li>
      </ul>
    </section>

    <PlayersPlayerRoster v-else embers>
      <UIMaritLageIce v-if="iceShown" @gone="iceGone = true" />
      <DatesLeagueProgress v-else link />
    </PlayersPlayerRoster>
  </div>
</template>

<script setup lang="ts">
import { buildLeagueSeasonRanges, hasActiveSeasons } from '~/utils/leagueSettings'
import { initialSetWindowOpen, type InitialSetSummary } from '~/utils/cardSourceOptions'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { isUnlockFound } from '~/composables/unlocks/useUnlocks'

const { standings, games } = useLeagueState()
const { settings } = useLeagueSettings()
const { user, isAdmin } = useAuth()
// ↑ ↑ ↓ ↓ ← → ← → B A within a minute: THE KONAMI CODE (composables/unlocks/useKonami).
useKonami()
const { displayName } = usePlayerNames()
const { openCardImport, completed } = useCardImport()
const { access: cameraAccess, requesting: cameraRequesting, hint: cameraHint } = useCameraAccess()
const { cardpoolChange } = useRealtimeNotifications()

// The plain dark backdrop of the introduction instead of the grunge photo.
useHead({ bodyAttrs: { class: 'backdrop-plain' } })

/** No games yet: nothing to rank, the starting sets are what there is to see. */
const preseason = computed(() => games.value.length === 0)

const firstSeason = computed(() => {
  const config = settings.value.seasons
  return hasActiveSeasons(config) ? buildLeagueSeasonRanges(config)[0] ?? null : null
})

const firstSeasonLabel = computed(() => {
  if (!firstSeason.value) return 'Before the first games'
  const date = new Date(firstSeason.value.startMs).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
  return `${firstSeason.value.label} starts ${date}`
})

const { data: sets, pending, refresh } = useLazyFetch<{ players: InitialSetSummary[] }>('/api/initial-sets', {
  key: 'initial-sets',
  server: false,
  immediate: false,
})
watch(preseason, (value) => {
  if (value) void refresh()
}, { immediate: true })
watch(completed, () => {
  if (preseason.value) void refresh()
})
let reloadTimer: ReturnType<typeof setTimeout> | undefined
watch(() => cardpoolChange.value.seq, () => {
  if (!preseason.value) return
  clearTimeout(reloadTimer)
  reloadTimer = setTimeout(() => void refresh(), 400)
})
onBeforeUnmount(() => clearTimeout(reloadTimer))

const isSelf = (playerName: string) => normalizeDeckIdentityKey(playerName) === normalizeDeckIdentityKey(user.value ?? '')

/** Your own first, then those with a starting set, then by name. */
const sortedSets = computed(() => [...(sets.value?.players ?? [])].sort((left, right) =>
  Number(isSelf(right.playerName)) - Number(isSelf(left.playerName))
  || Number(right.cards > 0) - Number(left.cards > 0)
  || displayName(left.playerName).localeCompare(displayName(right.playerName))))

const ownSet = computed(() => sets.value?.players.find((entry) => isSelf(entry.playerName)) ?? null)

// "Initial Booster Display": from the day before Season 1 starts, until the
// first games, while the player's starting set is not finalized.
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => (clock = setInterval(() => (now.value = Date.now()), 60_000)))

// THE FORGOTTEN GOD (components/UI/MaritLageIce, server/utils/maritlage): on 1 visit in 100 the
// time bars are ice. Rolled in the browser once per visit; the server decides whether it may show.
const ICE_CHANCE = 1 / 100
const iceRolled = ref(false)
const iceGone = ref(false)
const iceShown = computed(() => iceRolled.value && !iceGone.value && !isUnlockFound('maritlage'))
onMounted(() => {
  if (user.value && !isUnlockFound('maritlage') && Math.random() < ICE_CHANCE) iceRolled.value = true
})
onBeforeUnmount(() => clearInterval(clock))

const canScanInitialSet = computed(() =>
  Boolean(user.value)
  && Boolean(sets.value)
  && !ownSet.value?.finalized
  && initialSetWindowOpen(firstSeason.value?.startMs ?? null, games.value.length, now.value))

const cameraProblem = ref('')
const { status: starterStatus, ensure: ensureStarter } = useStarterStatus()
if (user.value) void ensureStarter(user.value)

async function scanInitialSet() {
  cameraProblem.value = ''
  // With allowed starter sets the display is chosen and opened on its own page.
  const starter = starterStatus.value ?? (user.value ? await ensureStarter(user.value) : null)
  if (starter?.required) {
    await navigateTo(STARTING_DISPLAY_PATH)
    return
  }
  const opened = await openCardImport({ source: { kind: 'initial' }, context: 'Starting set' })
  if (!opened) {
    cameraProblem.value = `${cameraAccess.value === 'denied' ? 'The camera is blocked.' : 'The camera cannot be used here.'} ${cameraHint.value}.`
  }
}

const busy = ref(false)
const actionError = ref('')
const { askConfirm } = useConfirmDialog()
async function finalize(playerName: string, reopen = false) {
  if (!reopen && !await askConfirm({
    title: 'Finalize your starting set?',
    message: 'You cannot add more cards to it afterwards.',
    confirmLabel: 'Finalize',
  })) return
  busy.value = true
  actionError.value = ''
  try {
    await $fetch(`/api/players/${encodeURIComponent(playerName)}/initial-set/finalize`, {
      method: 'POST',
      body: { reopen },
    })
    await refresh()
  } catch (error: any) {
    actionError.value = error?.data?.statusMessage ?? 'Could not change the starting set.'
  } finally {
    busy.value = false
  }
}

function playerRoute(playerName: string) {
  return `/players/${encodeURIComponent(playerName)}`
}
</script>

<style lang="scss" scoped>
.dashboard-heading {
  // Lets the title size itself against the heading's width (cqi below).
  container-type: inline-size;

  // The league name in Jost 600 is ~16.3em wide: dividing by 17 keeps it on
  // one line on phones; wider screens use the usual heading size.
  & :deep(.ornate-heading__title) {
    font-size: min(clamp(1.5rem, 2.4vw, 2.1rem), 100cqi / 17);
    white-space: nowrap;
  }
}

.starting-sets {
  display: flex;
  flex-direction: column;
  gap: $spacing-6;
  width: min(100%, 72rem);
  margin: 0 auto $spacing-12;
}

.starting-sets__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: $spacing-4;
}

.starting-sets__eyebrow {
  @include ui-label(0.68rem);
  letter-spacing: 0.3em;
  color: $color-accent;
}

.starting-sets__title {
  font-size: $font-size-2xl;
}

.starting-sets__intro {
  max-width: 44rem;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.starting-sets__scan {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  padding: 12px 20px;
  border: 1px solid $color-accent;
  background: $color-accent;
  color: $color-text-inverse;
  font-family: $font-family-ui;
  font-weight: $font-weight-semibold;
  cursor: pointer;
  box-shadow: 0 0 40px -10px rgba($color-accent, 0.6);
  transition: background $transition-fast;

  svg {
    width: 22px;
    height: 22px;
  }

  &:hover:not(:disabled),
  &:focus-visible {
    background: $color-accent-light;
  }

  &:disabled {
    cursor: progress;
    opacity: 0.7;
  }
}

.starting-sets__note {
  color: $color-text-muted;
  font-size: $font-size-sm;

  &--error {
    color: $color-danger;
  }
}

.starting-sets__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
  gap: $spacing-4;
  list-style: none;
}

.starting-set {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  padding: $spacing-4;
  border: 1px solid rgba($color-accent, 0.25);
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($color-accent, 0.06), transparent 65%),
    linear-gradient(180deg, #15120f, #0a0908);
  box-shadow: inset 0 0 0 3px rgba(10, 9, 8, 0.9), inset 0 0 0 4px rgba($color-accent, 0.08);

  &--self {
    border-color: rgba($color-accent, 0.7);
  }

  &--empty {
    opacity: 0.7;
  }
}

.starting-set__player {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  color: $color-text;
  text-decoration: none;

  &:hover .starting-set__name {
    color: $color-accent;
  }
}

.starting-set__name {
  font-family: $font-family-ui;
  font-size: $font-size-lg;
  font-weight: $font-weight-semibold;
  transition: color $transition-fast;
}

.starting-set__set {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  min-height: 44px;
}

.starting-set__icon {
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  // Scryfall's set symbols are black: light them up on the dark plate.
  filter: invert(0.85) sepia(0.6) saturate(2) hue-rotate(5deg);
}

.starting-set__set-text {
  display: flex;
  flex-direction: column;
  min-width: 0;

  strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: $color-text-muted;
    font-size: $font-size-xs;
  }
}

.starting-set__foot {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  margin-top: auto;
  padding-top: $spacing-2;
  border-top: 1px solid $border-color;
}

.starting-set__state {
  color: $color-text-muted;
  @include ui-label(0.62rem);

  .starting-set--final & {
    color: $color-accent;
  }
}

.starting-set__link {
  margin-left: auto;
  color: $color-accent;
  text-decoration: none;
  @include ui-label(0.62rem);

  &:hover {
    color: $color-accent-light;
  }
}

.starting-set__action {
  padding: 4px 10px;
  border: 1px solid $color-accent;
  background: rgba($color-accent, 0.1);
  color: $color-accent;
  cursor: pointer;
  @include ui-label(0.62rem);

  &:hover:not(:disabled) {
    background: $color-accent;
    color: $color-text-inverse;
  }

  &--quiet {
    border-color: $border-color-strong;
    background: none;
    color: $color-text-muted;
  }

  &:disabled {
    cursor: progress;
    opacity: 0.6;
  }
}
</style>
