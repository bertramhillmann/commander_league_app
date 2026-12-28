<template>
  <UITopMenu />

  <div class="page page--admin-settings">
    <div class="settings-shell">
      <AdminNav />
      <header class="settings-hero">
        <div>
          <p class="settings-hero__eyebrow">Admin Controls</p>
          <h1 class="settings-hero__title">Shop</h1>
          <p class="settings-hero__subtitle">
            What the shop sells, for how many L-Points, and from when. Purchases already made keep the price they were bought for.
          </p>
        </div>

        <div class="settings-hero__actions">
          <button type="button" class="btn btn--primary" :disabled="saving || !loaded" @click="save">
            {{ saving ? 'Saving...' : 'Save Shop' }}
          </button>
        </div>
      </header>

      <p v-if="successMessage" class="form-msg form-msg--success" role="status">{{ successMessage }}</p>
      <p v-if="errorMessage" class="form-msg form-msg--error" role="alert">{{ errorMessage }}</p>

      <template v-if="loaded">
        <section class="settings-card">
          <div class="settings-card__header">
            <h2 class="settings-card__title">Loosters</h2>
          </div>
          <div class="settings-subgrid">
            <label class="form-field">
              <span class="form-label">Looster Cost (<IconsLPointIcon :size="12" />L-Points)</span>
              <input
                v-if="autoCost.cost !== null && form.autoLoosterCost"
                :value="autoCost.cost"
                type="number"
                class="form-input"
                disabled
              />
              <input v-else v-model.number="form.loosterCost" type="number" step="any" min="0" class="form-input" />
              <span v-if="form.autoLoosterCost && autoCost.cost === null" class="form-help form-help--error">
                There are no players yet: this price is used until players join.
              </span>
            </label>
            <label class="form-field">
              <span class="form-label">Prize Pool Share (%)</span>
              <input v-model.number="form.loosterPrizePoolShare" type="number" step="any" min="0" max="100" class="form-input" />
              <span class="form-help">How much of the euro price of a bought Looster the buyer owes the prize pool.</span>
            </label>
            <label class="toggle-field toggle-field--wide">
              <input v-model="form.autoLoosterCost" type="checkbox" class="toggle-field__input" />
              <span class="toggle-field__copy">
                <span class="toggle-field__label">Set the cost from the number of players</span>
                <span class="toggle-field__hint">
                  Every league game pays each player about {{ fmtWhole(AUTO_LOOSTER_LPOINTS_PER_GAME) }} L-Points, played or missed, so a player's L-Points grow with the number of players.
                  The price keeps the {{ fmtWhole(AUTO_LOOSTER_LOOSTERS_PER_PLAYER) }} Loosters per player of the {{ AUTO_LOOSTER_REFERENCE.year }} league
                  ({{ AUTO_LOOSTER_REFERENCE.players }} players, {{ AUTO_LOOSTER_REFERENCE.games }} games, {{ AUTO_LOOSTER_REFERENCE.cost }} L-Points).
                  Now: {{ autoCost.playerCount }} players × {{ fmtWhole(AUTO_LOOSTER_GAMES_PER_PLAYER) }} = {{ fmtWhole(autoCost.leagueGames) }} games
                  × {{ fmtWhole(AUTO_LOOSTER_LPOINTS_PER_GAME) }} = {{ fmtWhole(autoCost.lPointsPerPlayer) }} L-Points per player ÷ {{ fmtWhole(AUTO_LOOSTER_LOOSTERS_PER_PLAYER) }}
                  = <strong><IconsLPointIcon :size="12" />{{ autoCost.cost ?? '–' }} L-Points</strong>.
                  The cost follows when players join; Loosters already bought keep their price.
                </span>
              </span>
            </label>
            <label class="toggle-field toggle-field--wide">
              <input v-model="form.standardSetsOnly" type="checkbox" class="toggle-field__input" />
              <span class="toggle-field__copy">
                <span class="toggle-field__label">Only sets that were Standard legal</span>
                <span class="toggle-field__hint">When on, Loosters, Event-Sets and starting sets must come from a core set or expansion that was once Standard legal ({{ STANDARD_SETS.length }} sets). Irregular cards, and Event-Sets of an event whose set the admins chose, are not affected.</span>
              </span>
            </label>
          </div>
        </section>

        <section class="settings-card">
          <div class="settings-card__header">
            <h2 class="settings-card__title">Game Changer / Combo Slots</h2>
            <p class="settings-card__subtitle">Slots go on sale at the start of a season or on a date. Players who bought one keep it.</p>
          </div>
          <div v-for="slot in form.slots" :key="slot.label" class="settings-subgrid">
            <label class="form-field">
              <span class="form-label">{{ slot.label }} Cost (<IconsLPointIcon :size="12" />L-Points)</span>
              <input v-model.number="slot.cost" type="number" step="any" min="0" class="form-input" />
            </label>
            <label class="form-field">
              <span class="form-label">{{ slot.label }} On Sale From</span>
              <select v-model="slot.from" class="form-input">
                <option v-for="season in seasonOptions" :key="season.value" :value="season.value">{{ season.label }}</option>
                <option value="date">A date…</option>
              </select>
              <span v-if="slot.from !== 'date' && seasonProblem(slot.from)" class="form-help form-help--error">{{ seasonProblem(slot.from) }}</span>
            </label>
            <label v-if="slot.from === 'date'" class="form-field">
              <span class="form-label">{{ slot.label }} Release Date</span>
              <input v-model="slot.date" type="date" class="form-input" />
            </label>
          </div>
        </section>

        <section class="settings-card">
          <div class="settings-card__header">
            <h2 class="settings-card__title">Single Cards <small class="shop-cards__total">{{ form.cards.length }}</small></h2>
            <p class="settings-card__subtitle">
              Players can buy a card as often as they like (The Prismatic Piper only once); the shop asks first when it is in their cardpool already. Cards of a later season are shown in the shop already and can be bought once their season starts.
            </p>
          </div>

          <form class="shop-add" @submit.prevent="addCards">
            <label class="form-field shop-add__names">
              <span class="form-label">Add cards, one per line</span>
              <textarea v-model="addForm.text" rows="4" class="form-input" placeholder="Azorius Cluestone&#10;Evolving Wilds" spellcheck="false" />
            </label>
            <label class="form-field">
              <span class="form-label">Price (<IconsLPointIcon :size="12" />L-Points)</span>
              <input v-model.number="addForm.cost" type="number" step="any" min="0" class="form-input" />
            </label>
            <label class="form-field">
              <span class="form-label">On Sale From</span>
              <select v-model.number="addForm.season" class="form-input">
                <option v-for="season in seasonOptions" :key="season.value" :value="season.value">{{ season.label }}</option>
              </select>
            </label>
            <button type="submit" class="btn btn--muted" :disabled="!addForm.text.trim()">Add</button>
          </form>
          <p v-if="addMessage" class="form-help" role="status">{{ addMessage }}</p>

          <p v-if="!form.cards.length" class="form-help">No single cards: the shop only sells Loosters and slots.</p>
          <div v-for="group in cardsBySeason" :key="group.season" class="shop-season">
            <header class="shop-season__head">
              <h3 class="settings-card__title settings-card__title--small">
                {{ seasonLabel(group.season) }}
                <small class="shop-cards__total">{{ group.cards.length }}</small>
              </h3>
              <label class="shop-season__price">
                <span class="form-label">Price for all</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  class="form-input"
                  :value="commonPrice(group.cards)"
                  placeholder="mixed"
                  @change="setPriceForAll(group.cards, $event)"
                />
              </label>
            </header>
            <p v-if="seasonProblem(group.season)" class="form-help form-help--error">{{ seasonProblem(group.season) }}</p>

            <ul class="shop-rows">
              <li v-for="card in group.cards" :key="card.id" class="shop-row">
                <input v-model="card.name" type="text" class="form-input" aria-label="Card name" spellcheck="false" />
                <input v-model.number="card.cost" type="number" step="any" min="0" class="form-input" :aria-label="`Price of ${card.name}`" />
                <select v-model.number="card.season" class="form-input" :aria-label="`Season of ${card.name}`">
                  <option v-for="season in seasonOptions" :key="season.value" :value="season.value">Season {{ season.value }}</option>
                </select>
                <button type="button" class="btn btn--ghost shop-row__remove" :aria-label="`Remove ${card.name}`" @click="removeCard(card.id)">×</button>
              </li>
            </ul>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { buildLeagueSeasonRanges, hasActiveSeasons, type ShopRelease } from '~/utils/leagueSettings'
import type { AdminShopSettings } from '~/utils/shopOptions'
import { STANDARD_SETS } from '~/utils/standardSets'
import {
  AUTO_LOOSTER_GAMES_PER_PLAYER,
  AUTO_LOOSTER_LOOSTERS_PER_PLAYER,
  AUTO_LOOSTER_LPOINTS_PER_GAME,
  AUTO_LOOSTER_REFERENCE,
  calcAutoLoosterCost,
} from '~/utils/loosterPoints'

definePageMeta({ middleware: [] })

const { refreshSession, isAdmin } = useAuth()
await refreshSession()
if (!isAdmin.value) await navigateTo('/login')

const { settings, init, refresh: refreshSettings } = useLeagueSettings()
await init(true)

// An emptied number field holds ''.
type NumberField = number | ''
type SlotRow = { label: string, cost: NumberField, from: number | 'date', season: number, date: string }
type CardRow = { id: number, name: string, cost: NumberField, season: number }

const form = reactive({
  loosterCost: 0 as NumberField,
  autoLoosterCost: false,
  loosterPrizePoolShare: 50 as NumberField,
  standardSetsOnly: false,
  slots: [] as SlotRow[],
  cards: [] as CardRow[],
})
const playerCount = ref(0)
const loaded = ref(false)
const saving = ref(false)
const successMessage = ref('')
const errorMessage = ref('')
let nextCardId = 1

const { data, error: loadError } = await useFetch<AdminShopSettings>('/api/admin/shop', { key: 'admin-shop' })
if (data.value) applySettings(data.value)
else if (isAdmin.value) errorMessage.value = loadError.value?.data?.statusMessage ?? 'Failed to load the shop settings.'

function applySettings({ shop, cards, playerCount: players }: AdminShopSettings) {
  const slot = (label: string, cost: number, release: ShopRelease): SlotRow =>
    ({ label, cost, from: release.date ? 'date' : release.season, season: release.season, date: release.date })
  form.loosterCost = shop.loosterCost
  form.autoLoosterCost = shop.autoLoosterCost
  playerCount.value = players
  form.loosterPrizePoolShare = shop.loosterPrizePoolShare
  form.standardSetsOnly = shop.standardSetsOnly
  form.slots = [
    slot('Second Slot', shop.commanderSlot2Cost, shop.commanderSlot2Release),
    slot('Third Slot', shop.commanderSlot3Cost, shop.commanderSlot3Release),
  ]
  form.cards = cards.map((card) => ({ ...card, id: nextCardId++ }))
  loaded.value = true
}

// ── Automatic Looster cost ───────────────────────────────────────────────────

const autoCost = computed(() => calcAutoLoosterCost(playerCount.value))
const fmtWhole = (value: number) => Math.abs(value - Math.round(value)) < 0.05 ? String(Math.round(value)) : value.toFixed(1)

// ── Seasons ──────────────────────────────────────────────────────────────────

const seasonRanges = computed(() => hasActiveSeasons(settings.value.seasons) ? buildLeagueSeasonRanges(settings.value.seasons) : [])
const seasonOptions = computed(() => {
  const used = [...form.cards.map((card) => card.season), ...form.slots.map((slot) => slot.season)]
  const count = Math.max(settings.value.seasons.seasonCount, ...used)
  return Array.from({ length: count }, (_unused, index) => ({ value: index + 1, label: seasonLabel(index + 1) }))
})

function seasonLabel(season: number) {
  const range = seasonRanges.value[season - 1]
  return range ? `Season ${season} (starts ${range.startDate})` : `Season ${season}`
}

/** Why a season never comes with the saved league settings. */
function seasonProblem(season: number) {
  if (season === 1 || seasonRanges.value[season - 1]) return ''
  return seasonRanges.value.length
    ? `The league has only ${seasonRanges.value.length} season${seasonRanges.value.length === 1 ? '' : 's'}, so this never goes on sale.`
    : 'Seasons are not set up under Dates, so only Season 1 is on sale.'
}

// ── Single cards ─────────────────────────────────────────────────────────────

const addForm = reactive({ text: '', cost: 120 as NumberField, season: 1 })
const addMessage = ref('')

const cardsBySeason = computed(() => {
  const groups = new Map<number, CardRow[]>()
  for (const card of form.cards) groups.set(card.season, [...(groups.get(card.season) ?? []), card])
  return [...groups].sort(([left], [right]) => left - right).map(([season, cards]) => ({ season, cards }))
})

function addCards() {
  // Pasted lists often come with bullets.
  const names = addForm.text.split(/\r?\n/).map((line) => line.replace(/^[\s•·*–-]+/, '').trim()).filter(Boolean)
  const known = new Set(form.cards.map((card) => card.name.trim().toLowerCase()))
  const skipped: string[] = []
  let added = 0
  for (const name of names) {
    if (known.has(name.toLowerCase())) {
      skipped.push(name)
      continue
    }
    known.add(name.toLowerCase())
    form.cards.push({ id: nextCardId++, name, cost: addForm.cost, season: addForm.season })
    added++
  }
  addForm.text = ''
  addMessage.value = `${added} card${added === 1 ? '' : 's'} added to Season ${addForm.season}, not saved yet.`
    + (skipped.length ? ` Already in the list: ${skipped.join(', ')}.` : '')
}

function removeCard(id: number) {
  form.cards = form.cards.filter((card) => card.id !== id)
}

function commonPrice(cards: CardRow[]) {
  return cards.every((card) => card.cost === cards[0]!.cost) ? cards[0]!.cost : ''
}

function setPriceForAll(cards: CardRow[], event: Event) {
  const price = (event.target as HTMLInputElement).valueAsNumber
  if (!Number.isFinite(price)) return
  for (const card of cards) card.cost = price
}

// ── Saving ───────────────────────────────────────────────────────────────────

async function save() {
  successMessage.value = ''
  errorMessage.value = ''
  addMessage.value = ''
  const undated = form.slots.find((slot) => slot.from === 'date' && !slot.date)
  if (undated) {
    errorMessage.value = `Choose the release date of the ${undated.label.toLowerCase()}.`
    return
  }

  saving.value = true
  try {
    const [second, third] = form.slots.map((slot) => ({
      cost: slot.cost,
      release: { season: slot.from === 'date' ? slot.season : slot.from, date: slot.from === 'date' ? slot.date : '' },
    }))
    applySettings(await $fetch<AdminShopSettings>('/api/admin/shop', {
      method: 'PUT',
      body: {
        shop: {
          loosterCost: form.loosterCost,
          autoLoosterCost: form.autoLoosterCost,
          loosterPrizePoolShare: form.loosterPrizePoolShare,
          standardSetsOnly: form.standardSetsOnly,
          commanderSlot2Cost: second!.cost,
          commanderSlot2Release: second!.release,
          commanderSlot3Cost: third!.cost,
          commanderSlot3Release: third!.release,
        },
        cards: form.cards.map(({ name, cost, season }) => ({ name, cost, season })),
      },
    }))
    await refreshSettings()
    successMessage.value = 'Shop saved.'
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Failed to save the shop.'
  } finally {
    saving.value = false
  }
}
</script>

<style lang="scss" scoped src="~/assets/styles/admin-settings.scss" />

<style lang="scss" scoped>
.shop-cards__total {
  margin-left: $spacing-1;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.shop-add {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 140px 240px auto;
  align-items: start;
  gap: $spacing-3;

  textarea {
    resize: vertical;
  }

  .btn {
    margin-top: 22px;
  }
}

.shop-season {
  margin-top: $spacing-6;
}

.shop-season__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-2 $spacing-4;
  margin-bottom: $spacing-2;
  padding-bottom: $spacing-2;
  border-bottom: 1px solid rgba($border-color, 0.5);
}

.shop-season__price {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  white-space: nowrap;

  .form-input {
    width: 110px;
  }
}

.shop-rows {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: $spacing-2 $spacing-6;
  margin: 0;
  padding: 0;
  list-style: none;
}

.shop-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 90px 120px 40px;
  gap: $spacing-2;
}

.shop-row__remove {
  padding: 0;
  font-size: 1.2rem;
  line-height: 1;
}

@media (max-width: 1100px) {
  .shop-rows {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 760px) {
  .shop-add {
    grid-template-columns: 1fr 1fr;

    .btn {
      grid-column: 1 / -1;
      margin-top: 0;
    }
  }

  .shop-add__names {
    grid-column: 1 / -1;
  }

  // The name on a line of its own, so it can be read.
  .shop-row {
    grid-template-columns: 1fr 1fr 40px;
    padding-bottom: $spacing-2;

    > :first-child {
      grid-column: 1 / -1;
    }
  }
}
</style>
