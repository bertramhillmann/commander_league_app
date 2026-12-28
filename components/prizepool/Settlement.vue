<template>
  <div>
    <div v-if="result.problems.length" class="pp-note pp-note--warning problems">
      {{ result.calculable ? 'Provisional:' : 'The budgets cannot be worked out yet:' }}
      <ul><li v-for="problem in result.problems" :key="problem">{{ problem }}</li></ul>
    </div>

    <section class="pp-section">
      <header class="pp-head">
        <div>
          <h2 class="pp-title">Who gets how much</h2>
          <p class="pp-text">
            Contribution, minus the levy, plus the bonus: that is the claim at purchase prices. The market step then changes every claim by the same factor.
            {{ ceremony ? 'Fixed when the prize-giving began.' : '' }}
          </p>
        </div>
      </header>

      <div class="pp-metrics">
        <div class="pp-metric"><span class="pp-label">Bonus pool</span><strong>{{ formatCents(result.bonusPool) }}</strong><small>{{ result.statusPool ? `${formatCents(result.statusPool)} of it waived or not qualified` : 'from the levies' }}</small></div>
        <div class="pp-metric"><span class="pp-label">Pool at purchase</span><strong>{{ formatCents(result.costTotal) }}</strong></div>
        <div class="pp-metric"><span class="pp-label">Pool today</span><strong>{{ formatCents(result.marketTotal) }}</strong></div>
        <div class="pp-metric"><span class="pp-label">Market factor</span><strong>{{ factor }}</strong><small>the same for everyone</small></div>
      </div>
      <p v-if="result.fallbackBonus" class="pp-note">Nobody in the upper half can receive the bonus, so the best active player gets all of it.</p>

      <UITableScroll label="Budgets">
        <table class="pp-table">
          <thead>
            <tr>
              <th class="is-num">Rank</th><th>Player</th><th class="is-num">Contributed</th><th class="is-num">Levy</th><th class="is-num">Bonus</th>
              <th class="is-num">Claim</th><th class="is-num">Market step</th><th class="is-num">Budget</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in result.rows" :key="row.id">
              <td class="is-num">{{ row.rank }}</td>
              <td class="is-name">{{ nameOf(row.id) }}<span v-if="row.status !== 'active'" class="pp-sub">{{ PRIZE_POOL_STATUS_LABELS[row.status] }}</span></td>
              <td class="is-num">{{ formatCents(row.paid) }}</td>
              <td class="is-num"><template v-if="row.levy"><span class="pp-down">−{{ formatCents(row.levy) }}</span><span class="pp-sub">{{ formatShare(row.levyRate) }}</span></template><template v-else>–</template></td>
              <td class="is-num"><template v-if="row.bonus"><span class="pp-up">+{{ formatCents(row.bonus) }}</span><span class="pp-sub">{{ formatShare(row.bonusShare) }}</span></template><template v-else>–</template></td>
              <td class="is-num">{{ formatCents(row.claim) }}</td>
              <td class="is-num is-muted">{{ row.budget === null || row.claim === null ? '–' : signed(row.budget - row.claim) }}</td>
              <td class="is-num is-strong">{{ formatCents(row.budget) }}</td>
            </tr>
          </tbody>
          <tfoot v-if="result.calculable">
            <tr>
              <td /><td class="is-name">Total</td>
              <td class="is-num">{{ total('paid') }}</td><td class="is-num">−{{ total('levy') }}</td><td class="is-num">+{{ total('bonus') }}</td>
              <td class="is-num">{{ total('claim') }}</td><td /><td class="is-num">{{ total('budget') }}</td>
            </tr>
          </tfoot>
        </table>
      </UITableScroll>
      <p v-if="result.calculable" class="pp-note" :class="balanced ? 'pp-note--good' : 'pp-note--warning'">
        {{ balanced ? 'It adds up to the cent: levies equal the bonus, claims equal the contributions, budgets equal the market value.' : 'The totals do not match. Please do not begin the prize-giving.' }}
      </p>
    </section>

    <section v-if="comparison.length" class="pp-section">
      <header class="pp-head">
        <div>
          <h2 class="pp-title">The four curves compared</h2>
          <p class="pp-text">Budgets with the progressive model and each combination of levy and bonus. The base share and the factors stay as they are set.</p>
        </div>
      </header>
      <UITableScroll label="Comparison">
        <table class="pp-table">
          <thead><tr><th>Player</th><th v-for="column in comparison" :key="column.label" class="is-num">{{ column.label }}<span v-if="column.current" class="pp-sub">in use</span></th></tr></thead>
          <tbody>
            <tr v-for="(row, index) in result.rows" :key="row.id">
              <td class="is-name">{{ row.rank }}. {{ nameOf(row.id) }}</td>
              <td v-for="column in comparison" :key="column.label" class="is-num" :class="{ 'is-strong': column.current }">{{ formatCents(column.budgets[index]) }}</td>
            </tr>
          </tbody>
        </table>
      </UITableScroll>
    </section>
  </div>
</template>

<script setup lang="ts">
import { calcPrizePool, PRIZE_POOL_CURVE_LABELS, PRIZE_POOL_STATUS_LABELS, sumOf, type PrizePoolCurve } from '~/utils/prizePoolCalc'

const { state, ceremony, result, participants, productItems, nameOf } = usePrizePoolAdmin()

const factor = computed(() => result.value.costTotal
  ? `× ${(result.value.marketTotal / result.value.costTotal).toLocaleString('de-DE', { maximumFractionDigits: 3 })}` : '–')
const signed = (cents: number) => `${cents > 0 ? '+' : ''}${formatCents(cents)}`

type Column = 'paid' | 'levy' | 'bonus' | 'claim' | 'budget'
const sum = (column: Column) => sumOf(result.value.rows.map((row) => row[column] ?? 0))
const total = (column: Column) => formatCents(sum(column))
const balanced = computed(() => sum('levy') === sum('bonus') && sum('claim') === result.value.costTotal && sum('budget') === result.value.marketTotal)

const comparison = computed(() => {
  if (!result.value.calculable) return []
  const rules = ceremony.value?.rules ?? state.value.rules
  const players = ceremony.value?.players ?? participants.value
  const items = ceremony.value?.items ?? productItems.value
  const curves: PrizePoolCurve[] = ['geometric', 'linear']
  return curves.flatMap((levyCurve) => curves.map((bonusCurve) => ({
    label: `${PRIZE_POOL_CURVE_LABELS[levyCurve]} levy, ${PRIZE_POOL_CURVE_LABELS[bonusCurve].toLowerCase()} bonus`,
    current: rules.model === 'progressive' && rules.levyCurve === levyCurve && rules.bonusCurve === bonusCurve,
    budgets: calcPrizePool(players, items, { ...rules, model: 'progressive', levyCurve, bonusCurve }).rows.map((row) => row.budget),
  })))
})
</script>

<style lang="scss" scoped src="~/assets/styles/prize-pool.scss"></style>
<style lang="scss" scoped>
.problems { margin-bottom: $spacing-6; }
</style>
