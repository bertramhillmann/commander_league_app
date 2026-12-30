<template>
  <TicketsTicketFrame :open="item !== null" labelledby="pool-item-title" @close="$emit('close')">
    <form class="form" @submit.prevent="submit">
      <p class="form__eyebrow">Prize pool</p>
      <h2 id="pool-item-title" class="form__title">{{ item === 'new' ? 'Add an item' : 'Edit the item' }}</h2>

      <label class="pp-field">
        <span class="pp-label">Description</span>
        <input v-model="description" type="text" class="pp-input" maxlength="200" required placeholder="Path to Exile PF20 #1 F">
        <span class="pp-sub">
          <template v-if="description.trim()">Recognised as: {{ recognised }}</template>
          <template v-else>Cards: name, set code, #number, F (foil) or NF. Boosters: set code and “Play / Collector Booster”.</template>
        </span>
      </label>

      <fieldset class="form__language">
        <legend class="pp-label">Language</legend>
        <label v-for="(name, code) in PRIZE_POOL_LANGUAGES" :key="code" class="form__choice">
          <input v-model="language" type="radio" name="pool-item-language" :value="code"> {{ name }}
        </label>
        <span class="pp-sub">German and English copies are separate products with their own market price.</span>
      </fieldset>

      <div class="form__row">
        <label class="pp-field">
          <span class="pp-label">Date</span>
          <input v-model="date" type="date" class="pp-input" required>
        </label>
        <label class="pp-field">
          <span class="pp-label">Price paid in euro</span>
          <input v-model.number="price" type="number" class="pp-input" min="0.01" :max="MAX_PRICE_EURO" step="0.01" required>
          <span v-if="tooExpensive" class="pp-sub pp-down">At most {{ formatCents(MAX_PRIZE_POOL_ITEM_CENTS) }} per item.</span>
        </label>
      </div>

      <fieldset class="form__shares">
        <legend class="pp-label">Contributed by</legend>
        <div v-for="(share, index) in shares" :key="index" class="form__share">
          <select v-model="share.playerName" class="pp-input" required :aria-label="`Contributor ${index + 1}`">
            <option value="" disabled>Choose a player</option>
            <option v-for="name in playerOptions" :key="name" :value="name">{{ displayName(name) }}</option>
          </select>
          <template v-if="shares.length > 1">
            <input v-model.number="share.amountEuro" type="number" class="pp-input pp-input--short" min="0" step="0.01" required :aria-label="`Share of contributor ${index + 1} in euro`">
            <button type="button" class="pp-btn pp-btn--small" :aria-label="`Remove contributor ${index + 1}`" @click="shares.splice(index, 1)">×</button>
          </template>
        </div>
        <div class="pp-tools">
          <button type="button" class="pp-btn pp-btn--small" @click="addShare">Shared with another player</button>
          <button v-if="shares.length > 1" type="button" class="pp-btn pp-btn--small" @click="splitEvenly">Split evenly</button>
          <span v-if="shares.length > 1" class="pp-sub" :class="{ 'pp-down': openCents }">
            {{ openCents ? `${formatCents(Math.abs(openCents))} ${openCents > 0 ? 'missing' : 'too much'}` : 'Adds up' }}
          </span>
        </div>
      </fieldset>

      <p v-if="failure" class="pp-note pp-note--warning" role="alert">{{ failure }}</p>
      <div class="form__actions">
        <button type="button" class="pp-btn" @click="$emit('close')">Cancel</button>
        <button type="submit" class="pp-btn pp-btn--major" :disabled="saving || tooExpensive || (shares.length > 1 && openCents !== 0)">{{ saving ? 'Saving…' : 'Save item' }}</button>
      </div>
    </form>
  </TicketsTicketFrame>
</template>

<script setup lang="ts">
import { apportion } from '~/utils/prizePoolCalc'
import { itemContributions, MAX_PRIZE_POOL_ITEM_CENTS, PRIZE_POOL_LANGUAGES, type PrizePoolItemRecord, type PrizePoolLanguage } from '~/utils/prizePoolItems'
import { describePrizePoolProduct, parsePrizePoolProduct } from '~/utils/prizePoolProducts'
import { leagueToday } from '~/utils/timeZone'

const props = defineProps<{ item: PrizePoolItemRecord | 'new' | null }>()
const emit = defineEmits<{ close: [] }>()

const { items, attempt, failure } = usePrizePoolAdmin()
const { allStandings } = useLeagueState()
const { displayName } = usePlayerNames()
const { findByCode } = useCatalogSets()

const description = ref('')
const date = ref('')
const price = ref<number | ''>('')
const language = ref<PrizePoolLanguage>('en')
const MAX_PRICE_EURO = MAX_PRIZE_POOL_ITEM_CENTS / 100
const shares = ref<Array<{ playerName: string, amountEuro: number | '' }>>([])
const saving = ref(false)

const playerOptions = computed(() => allStandings.value.map((entry) => entry.name).sort((a, b) => displayName(a).localeCompare(displayName(b))))
const recognised = computed(() => {
  const product = parsePrizePoolProduct(description.value, language.value)
  return describePrizePoolProduct(product, findByCode(product.set)?.name)
})

watch(() => props.item, (item) => {
  if (!item) return
  const known = item === 'new' ? null : item
  failure.value = ''
  description.value = known?.description ?? ''
  date.value = known?.date ?? leagueToday()
  price.value = known?.priceEuro ?? ''
  language.value = known?.language ?? 'en'
  // A name that is no player's ("Unassigned") is left open, to be chosen.
  shares.value = known
    ? itemContributions(known).map((share) => ({ ...share, playerName: playerOptions.value.includes(share.playerName) ? share.playerName : '' }))
    : [{ playerName: '', amountEuro: '' }]
})

const cents = (euro: number | '') => Math.round(Number(euro) * 100)
/** 200 € or more: no single item may cost that much. */
const tooExpensive = computed(() => cents(price.value) > MAX_PRIZE_POOL_ITEM_CENTS)
/** What the shares still lack to the price. */
const openCents = computed(() => cents(price.value) - shares.value.reduce((sum, share) => sum + cents(share.amountEuro), 0))

function addShare() {
  if (shares.value.length === 1) shares.value[0]!.amountEuro = price.value
  shares.value.push({ playerName: '', amountEuro: 0 })
}

function splitEvenly() {
  const total = cents(price.value)
  apportion(shares.value.map(() => total / shares.value.length), total)
    .forEach((part, index) => { shares.value[index]!.amountEuro = part / 100 })
}

async function submit() {
  if (!props.item || saving.value) return
  saving.value = true
  const id = props.item === 'new' ? null : props.item.id
  const saved = await attempt(async () => {
    const { item } = await $fetch<{ item: PrizePoolItemRecord }>(id ? `/api/prize-pool-items/${id}` : '/api/prize-pool-items', {
      method: id ? 'PUT' : 'POST',
      body: {
        description: description.value,
        date: date.value,
        priceEuro: price.value,
        language: language.value,
        ...(shares.value.length > 1 ? { shares: shares.value } : { playerName: shares.value[0]!.playerName }),
      },
    })
    items.value = [item, ...items.value.filter((entry) => entry.id !== item.id)]
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  })
  saving.value = false
  if (saved) emit('close')
}
</script>

<style lang="scss" scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
}

.form__eyebrow {
  @include ui-label(0.68rem);
  letter-spacing: 0.3em;
  color: $color-accent;
  text-align: center;
}

.form__title {
  margin-top: -$spacing-2;
  font-size: $font-size-2xl;
  text-align: center;
}

.form__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: $spacing-4;
}

.form__shares {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;

  legend {
    margin-bottom: 6px;
  }
}

.form__language {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2 $spacing-4;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;

  legend {
    margin-bottom: 6px;
  }

  .pp-sub {
    flex-basis: 100%;
  }
}

.form__choice {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  cursor: pointer;
}

.form__share {
  display: flex;
  align-items: center;
  gap: $spacing-2;
}

.form__actions {
  display: flex;
  justify-content: flex-end;
  gap: $spacing-3;
}
</style>
