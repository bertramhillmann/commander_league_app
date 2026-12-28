<template>
  <div>
    <p v-if="locked" class="pp-note lock">The prize-giving has begun: rules, ranks and statuses are fixed.</p>

    <section class="pp-section">
      <header class="pp-head">
        <div>
          <h2 class="pp-title">Distribution rules</h2>
          <p class="pp-text">The lower half gives up part of its contributions; that becomes the upper half's bonus. Preset as in the league rules.</p>
        </div>
      </header>
      <form class="rules" @submit.prevent="save({ rules: form })">
        <label class="pp-field">
          <span class="pp-label">Model</span>
          <select v-model="form.model" class="pp-input" :disabled="locked"><option v-for="(label, value) in PRIZE_POOL_MODEL_LABELS" :key="value" :value="value">{{ label }}</option></select>
        </label>
        <label class="pp-field">
          <span class="pp-label">Base share in %</span>
          <input v-model.number="basePercent" type="number" min="0" max="100" step="0.1" required class="pp-input" :disabled="locked || form.model === 'none'">
        </label>
        <label class="pp-field">
          <span class="pp-label">Levy</span>
          <select v-model="form.levyCurve" class="pp-input" :disabled="locked || form.model !== 'progressive'"><option v-for="(label, value) in PRIZE_POOL_CURVE_LABELS" :key="value" :value="value">{{ label }}</option></select>
        </label>
        <label class="pp-field">
          <span class="pp-label">Levy factor per rank</span>
          <input v-model.number="form.levyBase" type="number" min="1" max="100" step="0.01" required class="pp-input" :disabled="locked || form.model !== 'progressive' || form.levyCurve === 'linear'">
        </label>
        <label class="pp-field">
          <span class="pp-label">Bonus</span>
          <select v-model="form.bonusCurve" class="pp-input" :disabled="locked || form.model === 'none'"><option v-for="(label, value) in PRIZE_POOL_CURVE_LABELS" :key="value" :value="value">{{ label }}</option></select>
        </label>
        <label class="pp-field">
          <span class="pp-label">Bonus factor per rank</span>
          <input v-model.number="form.bonusBase" type="number" min="1" max="100" step="0.01" required class="pp-input" :disabled="locked || form.model === 'none' || form.bonusCurve === 'linear'">
        </label>
        <div class="pp-tools rules__actions">
          <button type="button" class="pp-btn" :disabled="locked" @click="form = { ...DEFAULT_PRIZE_POOL_RULES }">As in the league rules</button>
          <button type="submit" class="pp-btn pp-btn--major" :disabled="locked || !changed">{{ changed ? 'Save rules' : 'Saved' }}</button>
        </div>
      </form>
    </section>

    <section class="pp-section">
      <header class="pp-head">
        <div>
          <h2 class="pp-title">Players</h2>
          <p class="pp-text">Everyone who played or contributed. Ranks follow the league table as it would end today; enter one only to overrule it.</p>
        </div>
      </header>
      <UITableScroll label="Players">
        <table class="pp-table">
          <thead><tr><th class="is-num">Rank</th><th>Player</th><th class="is-num">Contributed</th><th>Set rank</th><th>Status</th></tr></thead>
          <tbody>
            <tr v-for="row in result.rows" :key="row.id">
              <td class="is-num is-strong">{{ row.rank }}</td>
              <td class="is-name">{{ nameOf(row.id) }}</td>
              <td class="is-num">{{ formatCents(row.paid) }}</td>
              <td>
                <input
                  :value="setting(row.id).rank ?? ''"
                  type="number"
                  min="1"
                  :max="result.rows.length"
                  step="1"
                  placeholder="table"
                  class="pp-input pp-input--short"
                  :disabled="locked"
                  :aria-label="`Rank of ${nameOf(row.id)}, set by hand`"
                  @change="setRank(row.id, $event.target as HTMLInputElement)"
                >
              </td>
              <td>
                <select :value="row.status" class="pp-input pp-input--auto" :disabled="locked" :aria-label="`Status of ${nameOf(row.id)}`" @change="setStatus(row.id, $event.target as HTMLSelectElement)">
                  <option v-for="(label, value) in PRIZE_POOL_STATUS_LABELS" :key="value" :value="value">{{ label }}</option>
                </select>
              </td>
            </tr>
          </tbody>
        </table>
      </UITableScroll>
      <p class="pp-text">
        <strong>Waived</strong>: everything they contributed goes to the bonus, they receive nothing.
        <strong>Not qualified</strong>: they give up the full levy, get no bonus and pick after everyone else.
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import {
  DEFAULT_PRIZE_POOL_RULES,
  PRIZE_POOL_CURVE_LABELS,
  PRIZE_POOL_MODEL_LABELS,
  PRIZE_POOL_STATUS_LABELS,
  type PrizePoolRules,
  type PrizePoolStatus,
} from '~/utils/prizePoolCalc'

const { state, ceremony, result, nameOf, save } = usePrizePoolAdmin()
const { askConfirm } = useConfirmDialog()
const locked = computed(() => Boolean(ceremony.value))

const same = (a: PrizePoolRules, b: PrizePoolRules) => (Object.keys(DEFAULT_PRIZE_POOL_RULES) as Array<keyof PrizePoolRules>).every((key) => a[key] === b[key])
const form = ref<PrizePoolRules>({ ...state.value.rules })
watch(() => state.value.rules, (rules, before) => {
  // A saved rank or status sends the rules along: they must not undo what is being typed.
  if (!same(rules, before)) form.value = { ...rules }
})
const changed = computed(() => !same(form.value, state.value.rules))
const basePercent = computed({
  get: () => Math.round(form.value.baseShare * 10000) / 100,
  set: (value) => { form.value.baseShare = Math.round(Number(value) * 100) / 10000 },
})

const setting = (id: string) => state.value.players.find((entry) => entry.id === id) ?? { id, status: 'active' as const, rank: null }

async function setRank(id: string, input: HTMLInputElement) {
  const before = setting(id).rank
  const saved = input.checkValidity() && await save({ player: { ...setting(id), rank: input.value === '' ? null : Number(input.value) } })
  if (!saved) input.value = String(before ?? '')
}

async function setStatus(id: string, select: HTMLSelectElement) {
  const before = setting(id).status
  const status = select.value as PrizePoolStatus
  const confirmed = status === 'active' || await askConfirm({
    title: `Set ${nameOf(id)} to “${PRIZE_POOL_STATUS_LABELS[status]}”?`,
    message: status === 'waived'
      ? 'Everything they contributed goes to the bonus pool, and they receive no prizes.'
      : 'They give up the full levy, get no bonus and pick after everyone else.',
    confirmLabel: PRIZE_POOL_STATUS_LABELS[status],
  })
  if (!confirmed || !await save({ player: { ...setting(id), status } })) select.value = before
}
</script>

<style lang="scss" scoped src="~/assets/styles/prize-pool.scss"></style>
<style lang="scss" scoped>
.lock { margin-bottom: $spacing-6; }

.rules {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: $spacing-4;
}

.rules__actions {
  grid-column: 1 / -1;
  justify-content: flex-end;
}
</style>
