<template>
  <UITopMenu />

  <div class="page page--admin-settings">
    <div class="settings-shell">
      <AdminNav />
      <header class="settings-hero">
        <div>
          <p class="settings-hero__eyebrow">Admin Controls</p>
          <h1 class="settings-hero__title">League Settings</h1>
          <p class="settings-hero__subtitle">
            Start the league, tune placement scoring, the Player Rating System, seasons, and the shop. Saved values override the utils defaults.
          </p>
        </div>

        <div class="settings-hero__actions">
          <button type="button" class="btn btn--muted" @click="loadDefaultsLocally">Load Utils Defaults</button>
          <button type="button" class="btn btn--ghost" :disabled="saving" @click="clearOverrides">Clear Saved Overrides</button>
          <button
            type="button"
            class="btn btn--primary"
            :disabled="saving || !canSavePlayerRatingWeights"
            @click="saveSettings"
          >
            {{ saving ? 'Saving...' : 'Save Settings' }}
          </button>
        </div>
      </header>

      <p v-if="successMessage" class="form-msg form-msg--success">{{ successMessage }}</p>
      <p v-if="errorMessage" class="form-msg form-msg--error">{{ errorMessage }}</p>


      <section class="settings-card">
        <div class="settings-card__header">
          <div>
            <h2 class="settings-card__title">Starting Displays</h2>
            <p class="settings-card__subtitle">
              The booster displays players may start the league with. A player's starting set holds the display's boosters × 15 cards
              (Draft Boosters) or × 14 (Play Boosters). Cards past that wait for an admin in the Cardpool Log.
            </p>
          </div>
        </div>

        <label class="toggle-field toggle-field--start" :class="{ 'toggle-field--live': form.starter.leagueStart }">
          <input v-model="form.starter.leagueStart" type="checkbox" class="toggle-field__input" />
          <span class="toggle-field__copy">
            <span class="toggle-field__label">Start the league</span>
            <span class="toggle-field__hint">
              While on, players entering the app see nothing but their account and a carousel of the allowed starter sets. Once they chose
              their display, they only add its boosters, one after another, until it is complete. Admin pages stay open. Takes effect when saved.
            </span>
          </span>
        </label>
        <p v-if="form.starter.leagueStart && !form.starter.sets.length" class="form-msg form-msg--error">
          Add at least one allowed starter set: without one, starting the league does nothing.
        </p>

        <h3 class="settings-card__title settings-card__title--small">Allowed Starter Sets</h3>
        <div class="starter-add">
          <label class="form-field starter-add__field">
            <span class="form-label">Add sets by name or code</span>
            <input
              v-model="starterAddText"
              type="text"
              class="form-input"
              list="starter-set-options"
              placeholder="e.g. Bloomburrow, DSK, Foundations"
              @keydown.enter.prevent="addStarterSets"
            />
            <span class="form-help">Several at once, separated by commas. Each gets 36 Play Boosters; change size and kind below.</span>
          </label>
          <button type="button" class="btn btn--muted" :disabled="!starterAddText.trim()" @click="addStarterSets">Add</button>
        </div>
        <datalist id="starter-set-options">
          <option v-for="set in starterSetOptions" :key="set.code" :value="set.name">{{ set.code.toUpperCase() }}</option>
        </datalist>

        <div v-if="form.starter.sets.length" class="starter-table">
          <div class="starter-table__row starter-table__row--head">
            <span>Set (name or code)</span>
            <span>Boosters</span>
            <span>Booster kind</span>
            <span>Cover picture (optional)</span>
            <span />
          </div>
          <div v-for="(row, rowIndex) in form.starter.sets" :key="rowIndex" class="starter-table__row">
            <label class="form-field">
              <span class="form-label starter-table__mobile-label">Set</span>
              <input v-model="row.query" type="text" class="form-input" list="starter-set-options" />
              <span class="form-help" :class="{ 'form-help--error': starterResolution(row.query).error }">
                {{ starterResolution(row.query).text }}
              </span>
            </label>
            <label class="form-field">
              <span class="form-label starter-table__mobile-label">Boosters</span>
              <input v-model.number="row.boosters" type="number" min="1" :max="MAX_DISPLAY_BOOSTERS" step="1" class="form-input" />
              <span class="form-help">{{ expectedStarterCards(row.boosters || 0, row.playBoosters) }} cards</span>
            </label>
            <label class="starter-table__check">
              <input v-model="row.playBoosters" type="checkbox" />
              <span>Play Boosters <small>{{ row.playBoosters ? '14 cards each' : 'off: Draft, 15 each' }}</small></span>
            </label>
            <label class="form-field">
              <span class="form-label starter-table__mobile-label">Cover picture</span>
              <input v-model="row.cover" type="url" class="form-input" placeholder="https://… (else card art from the set)" />
            </label>
            <button type="button" class="btn btn--ghost starter-table__remove" :aria-label="`Remove ${row.query}`" @click="form.starter.sets.splice(rowIndex, 1)">×</button>
          </div>
        </div>
        <p v-else class="form-help">No starter sets yet: players scan any starting set and finalize it by hand.</p>
      </section>

      <section class="settings-card">
        <div class="settings-card__header">
          <div>
            <h2 class="settings-card__title">League Window &amp; Demonstration</h2>
            <p class="settings-card__subtitle">Only games dated between League Start and League End are counted or shown. Before the league starts and after it ends, other games are left out. Leave a date empty to keep that side open.</p>
          </div>
        </div>

        <div class="settings-subgrid">
          <label class="form-field">
            <span class="form-label">League Start</span>
            <input v-model="form.seasons.leagueStartDate" type="date" class="form-input" />
          </label>
          <label class="form-field">
            <span class="form-label">League End</span>
            <input v-model="form.seasons.leagueEndDate" type="date" class="form-input" />
          </label>
          <label class="toggle-field toggle-field--wide">
            <input v-model="form.demo.enabled" type="checkbox" class="toggle-field__input" />
            <span class="toggle-field__copy">
              <span class="toggle-field__label">Demonstration mode</span>
              <span class="toggle-field__hint">Shows every game of the selected league year instead of the league window, for example last year's games before the new league starts. Turn it off when the league starts: while it is on, games in the league window are not shown.</span>
            </span>
          </label>
          <label v-if="form.demo.enabled" class="form-field">
            <span class="form-label">Demonstration League</span>
            <select v-model.number="form.demo.year" class="form-input">
              <option :value="null" disabled>Select a year</option>
              <option v-for="league in demoLeagueOptions" :key="league.year" :value="league.year">
                {{ league.year }} ({{ league.games }} games)
              </option>
            </select>
            <span v-if="leagueYearsError" class="form-help">{{ leagueYearsError }}</span>
          </label>
        </div>
        <p class="form-help">{{ gameScopeSummary }}</p>
      </section>

      <section class="settings-card">
        <div class="settings-card__header">
          <div>
            <h2 class="settings-card__title">Player Rating &amp; Seasons</h2>
            <p class="settings-card__subtitle">Standings are ranked by the Player Rating System. Seasons define the current-season window for recent form and season columns.</p>
          </div>
        </div>

        <label class="toggle-field">
          <input v-model="form.seasons.enabled" type="checkbox" class="toggle-field__input" />
          <span class="toggle-field__copy">
            <span class="toggle-field__label">Use season settings</span>
            <span class="toggle-field__hint">Splits the league window into equal seasons. Player Rating uses the current season window for recent form.</span>
          </span>
        </label>

        <div v-if="form.seasons.enabled" class="settings-subgrid">
          <label class="form-field">
            <span class="form-label">Number Of Seasons</span>
            <input v-model.number="form.seasons.seasonCount" type="number" step="1" min="1" class="form-input" />
            <span class="form-help">The league window is split into equal-length seasons unless a manual start date is set below.</span>
          </label>
        </div>

        <div v-if="form.seasons.enabled && generatedSeasonRanges.length" class="settings-subgrid">
          <label
            v-for="season in generatedSeasonRanges"
            :key="season.label"
            class="form-field"
          >
            <span class="form-label">{{ season.label }} start</span>
            <input
              v-model="form.seasons.seasonStartDates[season.index]"
              type="date"
              class="form-input"
              :placeholder="season.startDate"
            />
            <span class="form-help">Auto: {{ season.startDate }}. Ends {{ season.endDate }}.</span>
          </label>
        </div>

        <div class="settings-subgrid">
          <label class="form-field">
            <span class="form-label">Provisional Games</span>
            <input v-model.number="form.playerRating.provisionalGames" type="number" step="1" min="1" class="form-input" />
          </label>
          <label class="form-field">
            <span class="form-label">Games For Maximum Activity</span>
            <input v-model.number="form.playerRating.activityGamesForMax" type="number" step="1" min="1" class="form-input" />
            <span class="form-help">Counting games needed for maximum Activity. The maximum is reduced for completed seasons in which a player had fewer than 10 games. Future seasons and an ongoing season below 10 games do not affect it.</span>
          </label>
          <label class="form-field">
            <span class="form-label">Top Commanders Counted For Avg MMR</span>
            <input v-model.number="form.playerRating.topCommandersForAverageMmr" type="number" step="1" min="1" class="form-input" />
            <span class="form-help">Only the best N eligible commander MMRs count for the Average Commander MMR factor.</span>
          </label>
          <label class="form-field">
            <span class="form-label">Min Games For Commander To Count</span>
            <input v-model.number="form.playerRating.minimumGamesForAverageCommanderMmr" type="number" step="1" min="1" class="form-input" />
            <span class="form-help">Only commanders with at least this many games are eligible for the Average Commander MMR factor.</span>
          </label>
          <label class="form-field">
            <span class="form-label">Fallback MMR For Missing Commanders</span>
            <input v-model.number="form.playerRating.missingCommanderMmr" type="number" step="1" class="form-input" />
            <span class="form-help">If fewer than the target number of eligible commanders exist, the missing slots use this MMR value.</span>
          </label>
          <label class="toggle-field">
            <input v-model="form.playerRating.usePeakCommanderMmrForAverage" type="checkbox" class="toggle-field__input" />
            <span class="toggle-field__copy">
              <span class="toggle-field__label">Use peak commander MMR for average</span>
              <span class="toggle-field__hint">When on, the Average Commander MMR factor uses each commander's highest-ever MMR instead of its current MMR.</span>
            </span>
          </label>
          <label class="toggle-field">
            <input v-model="form.playerRating.lPointMmrModifier.enabled" type="checkbox" class="toggle-field__input" />
            <span class="toggle-field__copy">
              <span class="toggle-field__label">Use MMR-based L-Points modifier</span>
              <span class="toggle-field__hint">For non-winning finishes, compare 50% player rating and 50% commander MMR against the pod average and adjust L-Points between -100% and +100%.</span>
            </span>
          </label>
          <label class="toggle-field">
            <input v-model="form.playerRating.commanderMMRPointModifier.enabled" type="checkbox" class="toggle-field__input" />
            <span class="toggle-field__copy">
              <span class="toggle-field__label">Use commander MMR point modifier</span>
              <span class="toggle-field__hint">Boost or soften point-based rating components depending on pod commander strength.</span>
            </span>
          </label>
          <label class="form-field">
            <span class="form-label">MMR Point Modifier Cap %</span>
            <input v-model.number="form.playerRating.commanderMMRPointModifier.maxModifierPercent" type="number" step="1" min="0" class="form-input" />
          </label>
        </div>

        <div class="settings-card__header settings-card__header--nested">
          <div>
            <h3 class="settings-card__title settings-card__title--small">Player Rating Weights</h3>
            <p class="settings-card__subtitle">Edit in percent. Saving is only allowed when the weights total exactly 100%.</p>
          </div>
          <div
            class="settings-weight-total"
            :class="{ 'settings-weight-total--invalid': !canSavePlayerRatingWeights }"
          >
            Total: {{ fmtWeight(playerRatingWeightTotal) }}%
          </div>
        </div>

        <div class="settings-weight-grid">
          <label
            v-for="field in playerRatingWeightFields"
            :key="field.key"
            class="form-field"
          >
            <span class="form-label">{{ field.label }}</span>
            <input
              v-model.number="form.playerRating.weights[field.key]"
              type="number"
              step="0.1"
              min="0"
              class="form-input"
            />
            <span class="form-help">{{ field.hint }}</span>
          </label>
        </div>
      </section>
      <section class="settings-card">
        <div class="settings-card__header">
          <div>
            <h2 class="settings-card__title">Placement Points</h2>
            <p class="settings-card__subtitle">Base points and l-points for 3-, 4-, and 5-player games.</p>
          </div>
        </div>

        <div class="placement-grid">
          <article v-for="playerCount in playerCounts" :key="playerCount" class="placement-panel">
            <h3 class="placement-panel__title">{{ playerCount }}-Player Game</h3>

            <div class="placement-panel__table">
              <div class="placement-panel__row placement-panel__row--head">
                <span>Place</span>
                <span>Points</span>
                <span>L-Points</span>
              </div>

              <div
                v-for="(rating, index) in form.points[playerCount]"
                :key="`${playerCount}-${index}`"
                class="placement-panel__row"
              >
                <span>{{ ordinal(index + 1) }}</span>
                <input v-model.number="rating.points" type="number" step="0.001" class="form-input" />
                <input v-model.number="rating.lPoints" type="number" step="0.01" class="form-input" />
              </div>
            </div>
          </article>
        </div>
      </section>

      <section class="settings-card">
        <div class="settings-card__header">
          <div>
            <h2 class="settings-card__title">Shop</h2>
            <p class="settings-card__subtitle">Configure league shop costs for boosters and commander slot upgrades.</p>
          </div>
        </div>

        <div class="settings-subgrid">
          <label class="form-field">
            <span class="form-label">Looster Cost (L-Points)</span>
            <input v-model.number="form.shop.loosterCost" type="number" step="1" min="0" class="form-input" />
          </label>
          <label class="form-field">
            <span class="form-label">Second Slot Cost (L-Points)</span>
            <input v-model.number="form.shop.commanderSlot2Cost" type="number" step="1" min="0" class="form-input" />
          </label>
          <label class="form-field">
            <span class="form-label">Third Slot Cost (L-Points)</span>
            <input v-model.number="form.shop.commanderSlot3Cost" type="number" step="1" min="0" class="form-input" />
          </label>
          <label class="toggle-field toggle-field--wide">
            <input v-model="form.shop.standardSetsOnly" type="checkbox" class="toggle-field__input" />
            <span class="toggle-field__copy">
              <span class="toggle-field__label">Only sets that were Standard legal</span>
              <span class="toggle-field__hint">When on, Loosters, drafts and starting sets must come from a core set or expansion that was once Standard legal ({{ standardSetCount }} sets). Irregular cards are not affected.</span>
            </span>
          </label>
        </div>
      </section>

    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { STANDARD_SETS } from '~/utils/standardSets'
import { DEFAULT_DISPLAY_BOOSTERS, MAX_DISPLAY_BOOSTERS, expectedStarterCards } from '~/utils/starterSets'
import {
  buildLeagueSeasonRanges,
  getResolvedLeagueSettings,
  PLAYER_RATING_WEIGHT_KEYS,
  type DemoConfig,
  type LeagueSettingsDocument,
  type PlayerRatingWeights,
  type ResolvedLeagueSettings,
  type SeasonConfig,
} from '~/utils/leagueSettings'

definePageMeta({ middleware: [] })

const { refreshSession: refreshAuthSession, isAdmin } = useAuth()
await refreshAuthSession()

if (!isAdmin.value) {
  await navigateTo('/login')
}

const { settings, init, applyLocalSettings } = useLeagueSettings()
const { refresh: refreshLeagueState } = useLeagueState()

await init(true)

const playerCounts = [3, 4, 5] as const

type EditableSettingsState = {
  points: Record<number, Array<{ points: number; lPoints: number }>>
  playerRating: {
    provisionalGames: number
    activityGamesForMax: number
    topCommandersForAverageMmr: number
    minimumGamesForAverageCommanderMmr: number
    missingCommanderMmr: number
    usePeakCommanderMmrForAverage: boolean
    lPointMmrModifier: {
      enabled: boolean
    }
    commanderMMRPointModifier: {
      enabled: boolean
      maxModifierPercent: number
    }
    weights: Record<keyof PlayerRatingWeights, number>
  }
  seasons: SeasonConfig
  shop: {
    loosterCost: number
    commanderSlot2Cost: number
    commanderSlot3Cost: number
    standardSetsOnly: boolean
  }
  demo: DemoConfig
  starter: {
    leagueStart: boolean
    /** query: the set as typed, a name or a code; the server stores its code and name. */
    sets: Array<{ query: string, boosters: number, playBoosters: boolean, cover: string }>
  }
}

const form = reactive<EditableSettingsState>(createEditableSettings(settings.value))
const standardSetCount = STANDARD_SETS.length

// League years that have games, for demonstration mode.
const { data: leagueYears, error: leagueYearsFetchError } = await useFetch<Array<{ year: number; games: number }>>(
  '/api/games/leagues',
  { key: 'admin-settings:league-years', default: () => [] },
)
const leagueYearsError = computed(() => (leagueYearsFetchError.value ? 'Could not load the league years.' : ''))
const demoLeagueOptions = computed(() => {
  const options = [...(leagueYears.value ?? [])]
  // Keep a saved year selectable even if it has no games left.
  if (form.demo.year !== null && !options.some((option) => option.year === form.demo.year)) {
    options.push({ year: form.demo.year, games: 0 })
  }
  return options.sort((left, right) => right.year - left.year)
})
const gameScopeSummary = computed(() => {
  if (form.demo.enabled) {
    return form.demo.year !== null
      ? `After saving, the league shows every game of ${form.demo.year} as a demonstration.`
      : 'Select a demonstration league. Until one is saved, the league window applies.'
  }
  const { leagueStartDate: start, leagueEndDate: end } = form.seasons
  if (start && end) return `After saving, games from ${start} to ${end} are counted.`
  if (start) return `After saving, games from ${start} on are counted.`
  if (end) return `After saving, games up to ${end} are counted.`
  return 'No league window is set: every game is counted.'
})

const playerRatingWeightFields: Array<{
  key: keyof PlayerRatingWeights
  label: string
  hint: string
}> = [
  { key: 'recentPerformance', label: 'Recent Form', hint: 'Recent finishes and current-season form.' },
  { key: 'allTimePerformance', label: 'Long-Term Performance', hint: 'Full-history adjusted performance.' },
  { key: 'seasonPoints', label: 'Season Points', hint: 'How strong your season-average points are across the active league seasons.' },
  { key: 'winRate', label: 'Win Rate', hint: 'How often a player turns games into wins.' },
  { key: 'commanderMMRContext', label: 'Finishes vs Stronger Opponents', hint: 'How often a player beats MMR-based placement expectations.' },
  { key: 'averageCommanderMMR', label: 'Average Commander MMR', hint: 'Average commander strength across the player pool.' },
  { key: 'commanderPoints', label: 'Activity', hint: 'A participation reward in which every played game counts toward the configured maximum.' },
  { key: 'clutch', label: 'Clutch', hint: 'Big wins and overperforming into tough pods.' },
  { key: 'commanderDiversity', label: 'Commander Diversity', hint: 'Maintaining results across more commanders.' },
]

const playerRatingWeightTotal = computed(() =>
  playerRatingWeightFields.reduce((sum, field) => sum + sanitizeNumber(form.playerRating.weights[field.key]), 0),
)

const canSavePlayerRatingWeights = computed(() => Math.abs(playerRatingWeightTotal.value - 100) < 0.001)

const generatedSeasonRanges = computed(() => buildLeagueSeasonRanges(form.seasons))

watch(
  settings,
  (nextSettings) => {
    applyEditableSettings(form, nextSettings)
  },
  { deep: true },
)

const saving = ref(false)
const successMessage = ref('')
const errorMessage = ref('')

function loadDefaultsLocally() {
  successMessage.value = ''
  errorMessage.value = ''
  applyEditableSettings(form, getResolvedLeagueSettings(null))
}

function handleAdminError(error: any, fallback: string) {
  if (error?.statusCode === 403 || error?.data?.statusCode === 403) {
    errorMessage.value = 'Your admin session expired. Please log in again.'
    return refreshAuthSession().then(() => {
      if (!isAdmin.value) return navigateTo('/login')
    })
  }
  errorMessage.value = error?.data?.statusMessage ?? fallback
}

async function saveSettings() {
  saving.value = true
  successMessage.value = ''
  errorMessage.value = ''

  try {
    if (!canSavePlayerRatingWeights.value) {
      errorMessage.value = `Player Rating weights must total 100%. Current total: ${fmtWeight(playerRatingWeightTotal.value)}%.`
      return
    }

    const response = await $fetch<{ settings: LeagueSettingsDocument | null }>('/api/settings', {
      method: 'PUT',
      body: { settings: toDocument(form) },
    })

    applyLocalSettings(response.settings ?? null)
    await refreshLeagueState()
    successMessage.value = 'League settings saved.'
  } catch (error: any) {
    await handleAdminError(error, 'Failed to save settings.')
  } finally {
    saving.value = false
  }
}

async function clearOverrides() {
  saving.value = true
  successMessage.value = ''
  errorMessage.value = ''

  try {
    const response = await $fetch<{ settings: LeagueSettingsDocument | null }>('/api/settings', {
      method: 'PUT',
      body: { settings: null },
    })

    applyLocalSettings(response.settings ?? null)
    applyEditableSettings(form, getResolvedLeagueSettings(null))
    await refreshLeagueState()
    successMessage.value = 'Saved overrides cleared. Utils defaults are active again.'
  } catch (error: any) {
    await handleAdminError(error, 'Failed to clear saved overrides.')
  } finally {
    saving.value = false
  }
}

// ── Starting displays ────────────────────────────────────────────────────────

type CatalogSet = { code: string, name: string, set_type?: string }
/** Every set Scryfall knows, for the set names and codes admins type. */
const catalogSets = ref<CatalogSet[]>([])
onMounted(async () => {
  catalogSets.value = await $fetch<CatalogSet[]>('/api/card-catalog/sets').catch(() => [])
})
// Main sets only in the suggestions, by name.
const starterSetOptions = computed(() => catalogSets.value
  .filter((set) => set.set_type === 'expansion' || set.set_type === 'core')
  .sort((left, right) => left.name.localeCompare(right.name)))

/** The set a typed name or code stands for, as the server resolves it (server/utils/starterDisplay). */
function starterResolution(query: string): { set: CatalogSet | null, text: string, error: boolean } {
  const typed = query.trim().toLowerCase()
  if (!typed) return { set: null, text: 'Type a set name or code.', error: true }
  if (!catalogSets.value.length) return { set: null, text: 'Checked when saved.', error: false }
  const exact = catalogSets.value.find((set) => set.code.toLowerCase() === typed)
    ?? catalogSets.value.find((set) => set.name.toLowerCase() === typed)
  if (exact) return { set: exact, text: `${exact.name} (${exact.code.toUpperCase()})`, error: false }
  const partial = catalogSets.value.filter((set) => set.name.toLowerCase().includes(typed))
  const main = partial.filter((set) => set.set_type === 'expansion' || set.set_type === 'core')
  const match = partial.length === 1 ? partial[0] : main.length === 1 ? main[0] : null
  if (match) return { set: match, text: `${match.name} (${match.code.toUpperCase()})`, error: false }
  return partial.length
    ? { set: null, text: `Several sets match: ${partial.slice(0, 3).map((set) => set.code.toUpperCase()).join(', ')}… Use the code.`, error: true }
    : { set: null, text: 'No set has this name or code.', error: true }
}

const starterAddText = ref('')
function addStarterSets() {
  const typed = starterAddText.value.split(/[,;\n]/).map((part) => part.trim()).filter(Boolean)
  const known = new Set(form.starter.sets.map((row) => starterResolution(row.query).set?.code ?? row.query.trim().toLowerCase()))
  for (const query of typed) {
    const code = starterResolution(query).set?.code ?? query.toLowerCase()
    if (known.has(code)) continue
    known.add(code)
    form.starter.sets.push({ query, boosters: DEFAULT_DISPLAY_BOOSTERS, playBoosters: true, cover: '' })
  }
  starterAddText.value = ''
}


function weightsToPercent(weights: PlayerRatingWeights) {
  return Object.fromEntries(
    PLAYER_RATING_WEIGHT_KEYS.map((key) => [key, sanitizeNumber(weights[key] * 100)]),
  ) as Record<keyof PlayerRatingWeights, number>
}

function createEditableSettings(source: ResolvedLeagueSettings): EditableSettingsState {
  return {
    points: Object.fromEntries(
      playerCounts.map((playerCount) => [
        playerCount,
        source.points[playerCount].map((rating) => ({ points: rating.points, lPoints: rating.lPoints })),
      ]),
    ) as EditableSettingsState['points'],
    playerRating: {
      provisionalGames: source.playerRating.provisionalGames,
      activityGamesForMax: source.playerRating.activityGamesForMax,
      topCommandersForAverageMmr: source.playerRating.topCommandersForAverageMmr,
      minimumGamesForAverageCommanderMmr: source.playerRating.minimumGamesForAverageCommanderMmr,
      missingCommanderMmr: source.playerRating.missingCommanderMmr,
      usePeakCommanderMmrForAverage: source.playerRating.usePeakCommanderMmrForAverage,
      lPointMmrModifier: {
        enabled: source.playerRating.lPointMmrModifier.enabled,
      },
      commanderMMRPointModifier: {
        enabled: source.playerRating.commanderMMRPointModifier.enabled,
        maxModifierPercent: source.playerRating.commanderMMRPointModifier.maxModifierPercent,
      },
      weights: weightsToPercent(source.playerRating.weights),
    },
    seasons: {
      enabled: source.seasons.enabled,
      leagueStartDate: source.seasons.leagueStartDate,
      leagueEndDate: source.seasons.leagueEndDate,
      seasonCount: source.seasons.seasonCount,
      seasonStartDates: [...source.seasons.seasonStartDates],
    },
    shop: {
      loosterCost: source.shop.loosterCost,
      commanderSlot2Cost: source.shop.commanderSlot2Cost,
      commanderSlot3Cost: source.shop.commanderSlot3Cost,
      standardSetsOnly: source.shop.standardSetsOnly,
    },
    demo: {
      enabled: source.demo.enabled,
      year: source.demo.year,
    },
    starter: {
      leagueStart: source.starter.leagueStart,
      sets: source.starter.sets.map((set) => ({
        query: set.name || set.set.toUpperCase(),
        boosters: set.boosters,
        playBoosters: set.playBoosters,
        cover: set.cover ?? '',
      })),
    },
  }
}

function applyEditableSettings(target: EditableSettingsState, source: ResolvedLeagueSettings) {
  Object.assign(target, createEditableSettings(source))
}

function toDocument(source: EditableSettingsState): LeagueSettingsDocument {
  return {
    points: Object.fromEntries(
      playerCounts.map((playerCount) => [
        playerCount,
        source.points[playerCount].map((rating) => ({
          points: sanitizeNumber(rating.points),
          lPoints: sanitizeNumber(rating.lPoints),
        })),
      ]),
    ),
    playerRating: {
      provisionalGames: sanitizeInteger(source.playerRating.provisionalGames),
      activityGamesForMax: Math.max(1, sanitizeInteger(source.playerRating.activityGamesForMax)),
      topCommandersForAverageMmr: sanitizeInteger(source.playerRating.topCommandersForAverageMmr),
      minimumGamesForAverageCommanderMmr: sanitizeInteger(source.playerRating.minimumGamesForAverageCommanderMmr),
      missingCommanderMmr: sanitizeNumber(source.playerRating.missingCommanderMmr),
      usePeakCommanderMmrForAverage: source.playerRating.usePeakCommanderMmrForAverage,
      lPointMmrModifier: {
        enabled: source.playerRating.lPointMmrModifier.enabled,
      },
      commanderMMRPointModifier: {
        enabled: source.playerRating.commanderMMRPointModifier.enabled,
        maxModifierPercent: sanitizePositiveNumber(source.playerRating.commanderMMRPointModifier.maxModifierPercent),
      },
      weights: Object.fromEntries(
        PLAYER_RATING_WEIGHT_KEYS.map((key) => [key, sanitizePositiveNumber(source.playerRating.weights[key]) / 100]),
      ) as unknown as PlayerRatingWeights,
    },
    standings: {
      seasonalRanking: {
        enabled: source.seasons.enabled,
        leagueStartDate: source.seasons.leagueStartDate,
        leagueEndDate: source.seasons.leagueEndDate,
        seasonCount: Math.max(1, sanitizeInteger(source.seasons.seasonCount)),
        seasonStartDates: source.seasons.seasonStartDates.map((date) => (date ?? '').trim()),
      },
    },
    shop: {
      loosterCost: sanitizePositiveNumber(source.shop.loosterCost),
      commanderSlot2Cost: sanitizePositiveNumber(source.shop.commanderSlot2Cost),
      commanderSlot3Cost: sanitizePositiveNumber(source.shop.commanderSlot3Cost),
      standardSetsOnly: source.shop.standardSetsOnly,
    },
    demo: {
      enabled: source.demo.enabled,
      year: source.demo.year,
    },
    starter: {
      leagueStart: source.starter.leagueStart,
      sets: source.starter.sets
        .filter((row) => row.query.trim())
        .map((row) => {
          const match = starterResolution(row.query).set
          return {
            // A code when the set is known here; else as typed, for the server to resolve.
            set: match?.code ?? row.query.trim(),
            name: match?.name ?? '',
            boosters: Math.min(MAX_DISPLAY_BOOSTERS, Math.max(1, sanitizeInteger(row.boosters) || DEFAULT_DISPLAY_BOOSTERS)),
            playBoosters: row.playBoosters,
            ...(row.cover.trim() ? { cover: row.cover.trim() } : {}),
          }
        }),
    },
  }
}

function sanitizeNumber(value: number) {
  return Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0
}

function sanitizeInteger(value: number) {
  return Math.max(0, Math.round(Number.isFinite(value) ? value : 0))
}

function sanitizePositiveNumber(value: number) {
  return Math.max(0, sanitizeNumber(value))
}

function fmtWeight(value: number) {
  const normalized = sanitizeNumber(value)
  return normalized % 1 === 0 ? String(normalized) : normalized.toFixed(1).replace(/\.?0+$/, '')
}

function ordinal(value: number) {
  return { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th' }[value] ?? `${value}th`
}
</script>

<style lang="scss" scoped>
.page--admin-settings {
  min-height: 100vh;
}

.settings-shell {
  max-width: 1360px;
  margin: 0 auto;
  padding: $spacing-6 $spacing-6 $spacing-12;
  display: flex;
  flex-direction: column;
  gap: $spacing-6;
}

.settings-hero,
.settings-card {
  background: rgba($color-bg-card, 0.58);
  backdrop-filter: blur(10px);
  box-shadow: $shadow-md;
}

.settings-hero {
  display: flex;
  justify-content: space-between;
  gap: $spacing-6;
  padding: $spacing-6;
}

.settings-hero__eyebrow {
  margin: 0 0 $spacing-2;
  font-size: 11px;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba($color-primary-light, 0.8);
}

.settings-hero__title {
  margin: 0;
  color: $color-accent;
}

.settings-hero__subtitle {
  max-width: 720px;
  margin: $spacing-2 0 0;
  color: $color-text-muted;
}

.settings-hero__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: flex-end;
  gap: $spacing-2;
}

.settings-card {
  padding: $spacing-4;
}

.settings-card__header {
  margin-bottom: $spacing-4;
}

.settings-card__title {
  margin: 0;
  color: $color-accent;
}

.settings-card__subtitle {
  margin: $spacing-1 0 0;
  color: $color-text-muted;
}

.settings-mode-field {
  margin-bottom: $spacing-4;
  max-width: 420px;
}

.placement-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $spacing-4;
}

.placement-panel {
  padding: $spacing-4;
  background: rgba($color-bg-elevated, 0.54);
}

.placement-panel__title {
  margin: 0 0 $spacing-3;
  font-size: $font-size-base;
  color: $color-text;
}

.placement-panel__table {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
}

.placement-panel__row {
  display: grid;
  grid-template-columns: 60px 1fr 1fr;
  gap: $spacing-2;
  align-items: center;
}

.placement-panel__row--head {
  font-size: $font-size-xs;
  font-weight: $font-weight-semibold;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: $color-text-muted;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: $spacing-1;
}

.settings-subgrid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $spacing-3;
  margin-top: $spacing-2;
}

.settings-weight-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $spacing-3;
  margin-top: $spacing-2;
}

.settings-subgrid--single {
  grid-template-columns: minmax(0, 280px);
}

.settings-card__header--nested {
  margin-top: $spacing-4;
  align-items: flex-end;
}

.settings-card__title--small {
  font-size: 1rem;
}

.settings-weight-total {
  font-size: 0.95rem;
  font-weight: 700;
  color: $color-success;
}

.settings-weight-total--invalid {
  color: $color-danger;
}

.form-help {
  font-size: 0.8rem;
  color: rgba($color-text, 0.72);
}

.toggle-field {
  display: flex;
  align-items: flex-start;
  gap: $spacing-3;
  padding: $spacing-3 0;
  cursor: pointer;
}

.toggle-field--wide {
  grid-column: 1 / -1;
}

.toggle-field__input {
  margin-top: 2px;
}

.toggle-field__copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.toggle-field__label {
  color: $color-text;
  font-weight: $font-weight-semibold;
}

.toggle-field__hint {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.form-label {
  font-size: $font-size-xs;
  font-weight: $font-weight-semibold;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: $color-text-muted;
}

.form-input {
  appearance: none;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid rgba($border-color, 0.75);
  background: rgba($color-bg, 0.6);
  color: $color-text;
  font: inherit;
  transition: border-color $transition-fast, background $transition-fast;

  &:focus {
    outline: none;
    border-color: rgba($color-accent, 0.55);
    background: rgba($color-bg-elevated, 0.9);
  }
}

.btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 10px 16px;
  border: 1px solid transparent;
  border-radius: $border-radius-md;
  font: inherit;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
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

@media (max-width: 1100px) {
  .placement-grid,
  .settings-subgrid,
  .settings-weight-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

}

@media (max-width: 760px) {
  .settings-shell {
    padding-inline: $spacing-3;
  }

  .settings-hero {
    flex-direction: column;
  }

  .placement-grid,
  .settings-subgrid,
  .settings-weight-grid {
    grid-template-columns: 1fr;
  }

  .placement-panel__row {
    grid-template-columns: 50px 1fr 1fr;
  }
}

// ── Starting displays ────────────────────────────────────────────────────────

.toggle-field--start {
  margin-bottom: $spacing-2;
  padding: $spacing-3 $spacing-4;
  border: 1px solid rgba($color-accent, 0.25);
  background: rgba($color-bg-elevated, 0.4);

  .toggle-field__label {
    font-size: 1.05rem;
  }
}

.toggle-field--live {
  border-color: rgba($color-primary-light, 0.7);
  background: rgba($color-primary, 0.18);
  box-shadow: 0 0 18px -6px rgba($color-primary-light, 0.6);
}

.starter-add {
  display: flex;
  align-items: flex-start;
  gap: $spacing-2;
  margin: $spacing-2 0 $spacing-4;

  .btn {
    margin-top: 22px;
  }
}

.starter-add__field {
  flex: 1;
  max-width: 560px;
}

.starter-table {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
}

.starter-table__row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) 110px 170px minmax(0, 1.2fr) 40px;
  gap: $spacing-3;
  align-items: start;

  &--head {
    font-size: $font-size-xs;
    font-weight: $font-weight-semibold;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: $color-text-muted;
  }

  @media (max-width: $breakpoint-md) {
    grid-template-columns: 1fr 1fr;
    padding-bottom: $spacing-3;
    border-bottom: 1px solid rgba($border-color, 0.5);

    &--head {
      display: none;
    }
  }
}

.starter-table__mobile-label {
  display: none;

  @media (max-width: $breakpoint-md) {
    display: block;
  }
}

.starter-table__check {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  min-height: 38px;
  font-size: $font-size-sm;
  cursor: pointer;

  small {
    display: block;
    color: $color-text-muted;
    font-size: $font-size-xs;
  }
}

.starter-table__remove {
  padding: 8px 0;
  font-size: 1.2rem;
  line-height: 1;
}

.form-help--error {
  color: $color-danger;
}
</style>
