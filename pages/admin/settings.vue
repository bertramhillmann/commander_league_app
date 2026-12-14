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
            Tune placement scoring, the Player Rating System, seasons, and the shop. Saved values override the utils defaults.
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
            <h2 class="settings-card__title">Player Rating &amp; Seasons</h2>
            <p class="settings-card__subtitle">Standings are ranked by the Player Rating System. Seasons define the current-season window for recent form and season columns.</p>
          </div>
        </div>

        <label class="toggle-field">
          <input v-model="form.seasons.enabled" type="checkbox" class="toggle-field__input" />
          <span class="toggle-field__copy">
            <span class="toggle-field__label">Use season settings</span>
            <span class="toggle-field__hint">Splits the league into equal seasons. Player Rating uses the current season window for recent form.</span>
          </span>
        </label>

        <div v-if="form.seasons.enabled" class="settings-subgrid">
          <label class="form-field">
            <span class="form-label">League Start</span>
            <input v-model="form.seasons.leagueStartDate" type="date" class="form-input" />
          </label>
          <label class="form-field">
            <span class="form-label">League End</span>
            <input v-model="form.seasons.leagueEndDate" type="date" class="form-input" />
          </label>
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
        </div>
      </section>

    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  buildLeagueSeasonRanges,
  getResolvedLeagueSettings,
  PLAYER_RATING_WEIGHT_KEYS,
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
  }
}

const form = reactive<EditableSettingsState>(createEditableSettings(settings.value))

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
</style>
