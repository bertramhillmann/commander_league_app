<template>
  <div class="page page--prize-pool">
    <UIOrnateHeading tag="h1" eyebrow="Admins only" title="Prize Pool" subtitle="What everyone contributed, what it is worth today, who gets how much of it, and the prize-giving itself." />

    <div class="pp-metrics">
      <div class="pp-metric"><span class="pp-label">Items</span><strong>{{ items.length }}</strong><small>{{ products.length }} different products</small></div>
      <div class="pp-metric"><span class="pp-label">Contributed</span><strong>{{ formatCents(costTotal) }}</strong><small>at purchase prices</small></div>
      <div class="pp-metric">
        <span class="pp-label">Market value</span><strong>{{ formatCents(marketTotal) }}</strong>
        <small>{{ missing ? `${missing} without a price, counted at purchase price` : 'every item priced' }}</small>
      </div>
      <div class="pp-metric"><span class="pp-label">Prize-giving</span><strong>{{ phaseLabel }}</strong><small>{{ phaseHint }}</small></div>
    </div>

    <nav class="tabs" aria-label="Prize pool">
      <button
        v-for="entry in TABS"
        :key="entry.id"
        type="button"
        class="tabs__tab"
        :class="{ 'tabs__tab--on': tab === entry.id }"
        :aria-current="tab === entry.id ? 'page' : undefined"
        @click="router.replace({ query: { ...route.query, tab: entry.id } })"
      >
        {{ entry.label }}
      </button>
    </nav>

    <p v-if="error" class="pp-note pp-note--warning" role="alert">The prize pool could not be loaded. Please reload the page.</p>
    <template v-else>
      <p v-if="failure" class="pp-note pp-note--warning failure" role="alert">{{ failure }}</p>
      <PrizepoolPoolItems v-if="tab === 'items'" />
      <PrizepoolMarketPrices v-else-if="tab === 'prices'" />
      <p v-else-if="!tableLoaded" class="pp-empty">Reading the league table…</p>
      <PrizepoolDistributionRules v-else-if="tab === 'rules'" />
      <PrizepoolSettlement v-else-if="tab === 'settlement'" />
      <PrizepoolPrizeGiving v-else />
    </template>
  </div>
</template>

<script setup lang="ts">
import { itemValue, sumOf } from '~/utils/prizePoolCalc'

definePageMeta({ admin: true })
useHead({ title: 'Prize Pool' })

const TABS = [
  { id: 'items', label: 'Items' },
  { id: 'prices', label: 'Market prices' },
  { id: 'rules', label: 'Rules & players' },
  { id: 'settlement', label: 'Settlement' },
  { id: 'giving', label: 'Prize-giving' },
] as const

const route = useRoute()
const router = useRouter()
const { items, products, productItems, failure, tableLoaded, draft, load } = usePrizePoolAdmin()
const { error } = await useAsyncData('prize-pool:load', async () => {
  await load()
  return true
})

const tab = computed(() => TABS.find((entry) => entry.id === route.query.tab)?.id ?? 'items')
watch(tab, () => { failure.value = '' })
onBeforeUnmount(() => { failure.value = '' })

const costTotal = computed(() => sumOf(productItems.value.map((item) => item.costCents)))
const marketTotal = computed(() => sumOf(productItems.value.map(itemValue)))
const missing = computed(() => productItems.value.filter((item) => item.marketCents === null).length)
const phaseLabel = computed(() => (draft.value ? { draft: 'Draft', lottery: 'Lottery', done: 'Done', blocked: 'Stopped' }[draft.value.phase] : 'Not begun'))
const phaseHint = computed(() => (draft.value ? `${draft.value.left.length} items left` : 'prices and ranks can still change'))
</script>

<!-- Not scoped: its pp- classes are for the tabs (components/prizepool) too. -->
<style lang="scss" src="~/assets/styles/prize-pool.scss"></style>
<style lang="scss" scoped>
.page--prize-pool {
  max-width: 1240px;
}

.tabs {
  display: flex;
  gap: $spacing-1;
  margin: $spacing-6 0;
  border-bottom: 1px solid rgba($color-accent, 0.25);
  overflow-x: auto;
  scrollbar-width: none;
}

.tabs__tab {
  flex: none;
  padding: $spacing-3 $spacing-4;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: $color-text-muted;
  @include ui-label(0.7rem);
  cursor: pointer;

  &:hover {
    color: $color-text;
  }

  &--on {
    border-color: $color-accent;
    color: $color-accent;
  }
}

.failure {
  margin-bottom: $spacing-4;
}
</style>
