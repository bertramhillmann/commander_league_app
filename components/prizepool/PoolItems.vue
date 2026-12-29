<template>
  <section class="pp-section">
    <header class="pp-head">
      <h2 class="pp-title">Contributed items</h2>
      <div class="pp-tools">
        <input v-model="search" type="search" class="pp-input pp-input--auto" placeholder="Item or player…" aria-label="Search the items">
        <select v-model="player" class="pp-input pp-input--auto" aria-label="Contributed by">
          <option value="">All players</option>
          <option v-for="entry in contributors" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
        </select>
        <button type="button" class="pp-btn pp-btn--major" @click="edited = 'new'">Add item</button>
      </div>
    </header>

    <p v-if="ceremony" class="pp-note">
      The prize-giving uses the items as they were when it began. Changes made here now do not reach it.
    </p>
    <div v-else-if="orphans.length" class="pp-note pp-note--warning">
      {{ orphans.length }} {{ orphans.length === 1 ? 'item belongs' : 'items belong' }} to nobody in the league. Edit them and choose who contributed them; the prize-giving cannot begin before that.
    </div>

    <p v-if="!shown.length" class="pp-empty">{{ items.length ? 'No item matches.' : 'Nobody has contributed anything yet.' }}</p>
    <UITableScroll v-else label="Contributed items">
      <table class="pp-table">
        <thead>
          <tr><th>Item</th><th>Contributed by</th><th>Date</th><th class="is-num">Paid</th><th class="is-num">Market price</th><th><span class="sr-only">Actions</span></th></tr>
        </thead>
        <tbody>
          <tr v-for="item in shown" :key="item.id">
            <td class="is-name item">
              {{ item.description }}<span v-if="item.language === 'de'" class="lang">DE</span>
              <span class="pp-sub">{{ describe(item) }}</span>
            </td>
            <td>
              <span v-for="share in itemContributions(item)" :key="share.playerName" class="contributor">
                <span :class="{ 'pp-down': isOrphan(share.playerName) }">{{ displayName(share.playerName) }}</span>
                <span v-if="item.shares" class="is-muted"> {{ formatEuro(share.amountEuro) }}</span>
              </span>
            </td>
            <td class="is-muted date">{{ formatDay(item.date) }}</td>
            <td class="is-num">{{ formatEuro(item.priceEuro) }}</td>
            <td class="is-num" :class="market.get(item.id) === null ? 'is-muted' : 'is-strong'">{{ formatCents(market.get(item.id)) }}</td>
            <td class="is-num">
              <button type="button" class="pp-btn pp-btn--small" :aria-label="`Edit ${item.description}`" @click="edited = item">Edit</button>
              <button type="button" class="pp-btn pp-btn--small pp-btn--danger" :aria-label="`Delete ${item.description}`" @click="remove(item)">Delete</button>
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr><td class="is-name">{{ shown.length }} {{ shown.length === 1 ? 'item' : 'items' }}</td><td /><td /><td class="is-num">{{ formatEuro(shownTotal) }}</td><td /><td /></tr>
        </tfoot>
      </table>
    </UITableScroll>

    <PrizepoolItemDialog :item="edited" @close="edited = null" />
  </section>
</template>

<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatDay } from '~/utils/leagueTimeline'
import { formatEuro } from '~/utils/prizePoolDebt'
import { itemContributions, PRIZE_POOL_LANGUAGES, type PrizePoolItemRecord } from '~/utils/prizePoolItems'
import { describePrizePoolProduct, parsePrizePoolProduct } from '~/utils/prizePoolProducts'

const { items, productItems, participants, orphans, ceremony, tableLoaded, attempt } = usePrizePoolAdmin()
const { displayName } = usePlayerNames()
const { findByCode } = useCatalogSets()
const { askConfirm } = useConfirmDialog()

const search = ref('')
const player = ref('')
const edited = ref<PrizePoolItemRecord | 'new' | null>(null)

const market = computed(() => new Map(productItems.value.map((item) => [item.id, item.marketCents])))
const known = computed(() => new Set(participants.value.map((entry) => entry.id)))
const isOrphan = (name: string) => tableLoaded.value && !known.value.has(normalizeDeckIdentityKey(name))

const contributors = computed(() => {
  const names = new Map(items.value.flatMap(itemContributions).map((share) => [normalizeDeckIdentityKey(share.playerName), displayName(share.playerName)]))
  return [...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
})

const shown = computed(() => {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean)
  return items.value.filter((item) => {
    const shares = itemContributions(item)
    if (player.value && !shares.some((share) => normalizeDeckIdentityKey(share.playerName) === player.value)) return false
    const text = [item.description, PRIZE_POOL_LANGUAGES[item.language], ...shares.flatMap((share) => [share.playerName, displayName(share.playerName)])].join(' ').toLowerCase()
    return words.every((word) => text.includes(word))
  })
})
const shownTotal = computed(() => shown.value.reduce((sum, item) => sum + item.priceEuro, 0))

function describe(item: PrizePoolItemRecord) {
  const product = parsePrizePoolProduct(item.description, item.language)
  return describePrizePoolProduct(product, findByCode(product.set)?.name)
}

async function remove(item: PrizePoolItemRecord) {
  const confirmed = await askConfirm({
    title: `Delete “${item.description}”?`,
    message: `${formatEuro(item.priceEuro)} less in the prize pool, on the Statistics page too.`,
    confirmLabel: 'Delete item',
    danger: true,
  })
  if (!confirmed) return
  await attempt(async () => {
    await $fetch(`/api/prize-pool-items/${item.id}`, { method: 'DELETE' })
    items.value = items.value.filter((entry) => entry.id !== item.id)
  })
}
</script>

<style lang="scss" scoped>
.item { min-width: 13rem; }
// A German copy: another product, with its own market price.
.lang {
  margin-left: 0.4em;
  padding: 0 0.35em;
  border: 1px solid rgba($color-accent, 0.45);
  color: $color-accent;
  font-size: $font-size-xs;
  letter-spacing: 0.08em;
  vertical-align: 0.1em;
}
.date { white-space: nowrap; }
.contributor { display: block; white-space: nowrap; }

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
