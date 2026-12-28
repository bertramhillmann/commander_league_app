<template>
  <section class="pp-section">
    <header class="pp-head">
      <div>
        <h2 class="pp-title">Market prices</h2>
        <p class="pp-text">One price per product, used for every item of it. At the prize-giving it is what the item costs: the cheapest Cardmarket offer of the valuation day.</p>
      </div>
      <label class="pp-field">
        <span class="pp-label">Valuation day</span>
        <input :value="state.valuationDate" type="date" class="pp-input" :disabled="locked" @change="save({ valuationDate: ($event.target as HTMLInputElement).value })">
      </label>
    </header>

    <p v-if="locked" class="pp-note">The prize-giving has begun: prices are fixed. Links can still be changed.</p>
    <div class="pp-tools">
      <button type="button" class="pp-btn" :disabled="locked || suggesting || !openCards" @click="suggest">{{ suggesting ? 'Asking Scryfall…' : 'Suggest card prices' }}</button>
      <button type="button" class="pp-btn" :disabled="locked || !open.length" @click="useCosts">Open ones at purchase price</button>
      <label class="only"><input v-model="onlyOpen" type="checkbox"> Only to check ({{ toCheck.length }})</label>
    </div>
    <p class="pp-text">Suggestions are Cardmarket's trend prices from Scryfall, not the cheapest offer. Check them and confirm or correct each one.</p>

    <div v-if="report" class="pp-note" role="status">
      {{ report.found }} {{ report.found === 1 ? 'price' : 'prices' }} suggested.
      <ul v-if="report.skipped.length"><li v-for="entry in report.skipped" :key="entry.name">{{ entry.name }}: {{ entry.reason }}</li></ul>
    </div>

    <p v-if="!shown.length" class="pp-empty">{{ products.length ? 'Every product has a price.' : 'The prize pool is empty.' }}</p>
    <UITableScroll v-else label="Market prices">
      <table class="pp-table">
        <thead><tr><th>Product</th><th class="is-num">Items</th><th class="is-num">Ø paid</th><th class="is-num">Market price €</th><th class="is-num">Change</th><th>Look up</th><th>Cardmarket link</th></tr></thead>
        <tbody>
          <tr v-for="group in shown" :key="group.product.key">
            <td class="is-name product">{{ group.label }}<span class="pp-sub">{{ describePrizePoolProduct(group.product, setName(group)) }}</span></td>
            <td class="is-num">{{ group.count }}</td>
            <td class="is-num">{{ formatCents(average(group)) }}</td>
            <td class="is-num">
              <input
                :value="priceOf(group)?.priceEuro ?? ''"
                type="number"
                min="0"
                step="0.01"
                class="pp-input pp-input--short"
                placeholder="open"
                :disabled="locked"
                :aria-label="`Market price of ${group.label} in euro`"
                @change="setPrice(group, $event.target as HTMLInputElement)"
              >
              <span v-if="hint(group)" class="pp-sub">
                {{ hint(group) }}
                <button v-if="!locked" type="button" class="pp-btn pp-btn--small" @click="save({ prices: [{ key: group.product.key, priceEuro: priceOf(group)!.priceEuro }] })">Confirm</button>
              </span>
            </td>
            <td class="is-num" :class="change(group) < 0 ? 'pp-down' : 'pp-up'">{{ group.marketCents === null || !average(group) ? '' : `${change(group) > 0 ? '+' : ''}${change(group)} %` }}</td>
            <td>
              <span class="pp-links">
                <a :href="priceOf(group)?.cardmarketUrl || cardmarketSearchUrl(group.product, setName(group))" target="_blank" rel="noopener noreferrer">Cardmarket</a>
                <a v-if="scryfallProductUrl(group.product)" :href="scryfallProductUrl(group.product)" target="_blank" rel="noopener noreferrer">Scryfall</a>
              </span>
            </td>
            <td>
              <input :value="priceOf(group)?.cardmarketUrl ?? ''" type="url" class="pp-input link" placeholder="https://www.cardmarket.com/…" :aria-label="`Cardmarket link of ${group.label}`" @change="setLink(group, $event.target as HTMLInputElement)">
            </td>
          </tr>
        </tbody>
      </table>
    </UITableScroll>
  </section>
</template>

<script setup lang="ts">
import type { PrizePoolAdminState } from '~/utils/prizePoolAdmin'
import type { PrizePoolProductGroup } from '~/utils/prizePoolInventory'
import { cardmarketSearchUrl, describePrizePoolProduct, scryfallProductUrl } from '~/utils/prizePoolProducts'

const { state, products, ceremony, save, attempt } = usePrizePoolAdmin()
const { findByCode } = useCatalogSets()
const { askConfirm } = useConfirmDialog()

const locked = computed(() => Boolean(ceremony.value))
const priceByKey = computed(() => new Map(state.value.prices.map((entry) => [entry.key, entry])))
const priceOf = (group: PrizePoolProductGroup) => priceByKey.value.get(group.product.key)
const setName = (group: PrizePoolProductGroup) => findByCode(group.product.set)?.name
const average = (group: PrizePoolProductGroup) => Math.round(group.costCents / group.count)
const change = (group: PrizePoolProductGroup) => Math.round(((group.marketCents ?? 0) / average(group) - 1) * 100)

const open = computed(() => products.value.filter((group) => group.marketCents === null))
const openCards = computed(() => open.value.filter((group) => group.product.type === 'card').length)
const toCheck = computed(() => products.value.filter((group) => group.marketCents === null || hint(group)))
const onlyOpen = ref(false)
const shown = computed(() => (onlyOpen.value ? toCheck.value : products.value))

function hint(group: PrizePoolProductGroup) {
  const entry = priceOf(group)
  if (!entry || entry.priceEuro === null) return ''
  return { admin: '', scryfall: 'Trend price', cost: 'Purchase price' }[entry.source]
}

async function setPrice(group: PrizePoolProductGroup, input: HTMLInputElement) {
  const before = priceOf(group)?.priceEuro ?? ''
  const valid = input.checkValidity()
  const saved = valid && await save({ prices: [{ key: group.product.key, priceEuro: input.value === '' ? null : Number(input.value) }] })
  if (!saved) input.value = String(before)
}

async function setLink(group: PrizePoolProductGroup, input: HTMLInputElement) {
  const before = priceOf(group)?.cardmarketUrl ?? ''
  if (!await save({ prices: [{ key: group.product.key, cardmarketUrl: input.value }] })) input.value = before
}

async function useCosts() {
  const count = open.value.length
  const confirmed = await askConfirm({
    title: `Use the purchase price for ${count} ${count === 1 ? 'product' : 'products'}?`,
    message: 'Each open product gets the average price paid for it. You can still correct every one.',
    confirmLabel: 'Use purchase prices',
  })
  if (confirmed) await save({ prices: open.value.map((group) => ({ key: group.product.key, priceEuro: average(group) / 100, source: 'cost' as const })) })
}

const suggesting = ref(false)
const report = ref<{ found: number, skipped: Array<{ name: string, reason: string }> } | null>(null)
async function suggest() {
  suggesting.value = true
  await attempt(async () => {
    const response = await $fetch<{ state: PrizePoolAdminState, found: number, skipped: Array<{ name: string, reason: string }> }>('/api/admin/prize-pool/suggest-prices', { method: 'POST' })
    state.value = response.state
    report.value = response
  })
  suggesting.value = false
}
</script>

<style lang="scss" scoped src="~/assets/styles/prize-pool.scss"></style>
<style lang="scss" scoped>
.product { min-width: 12rem; }
.link { min-width: 11rem; }

.only {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: $color-text-muted;
  font-size: $font-size-sm;
  cursor: pointer;
}

input[type='checkbox'] {
  accent-color: $color-accent;
}
</style>
