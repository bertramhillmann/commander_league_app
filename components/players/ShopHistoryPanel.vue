<template>
  <section class="ledger" aria-labelledby="ledger-title">
    <header class="ledger__header">
      <div>
        <p class="ledger__eyebrow">{{ displayName(playerName) }}'s ledger</p>
        <h2 id="ledger-title" class="ledger__title">Shop history</h2>
      </div>
      <dl class="ledger__summary">
        <div class="ledger__summary-item">
          <dt>Purchases</dt>
          <dd>{{ summary.count }}</dd>
        </div>
        <div class="ledger__summary-item">
          <dt>L-Pts spent</dt>
          <dd>{{ fmtNumber(summary.points) }}</dd>
        </div>
        <div class="ledger__summary-item">
          <dt>Spent</dt>
          <dd>{{ fmtEuro(summary.euro) }}</dd>
        </div>
        <div class="ledger__summary-item">
          <dt>Cards</dt>
          <dd>{{ summary.cards }}</dd>
        </div>
      </dl>
    </header>

    <p v-if="loading" class="ledger__status">Opening the ledger…</p>
    <p v-else-if="error" class="ledger__status ledger__status--error">{{ error }}</p>

    <div v-else-if="purchases.length === 0" class="ledger__empty">
      <svg viewBox="0 0 120 120" class="ledger__empty-sigil" aria-hidden="true">
        <g fill="none" stroke="currentColor" stroke-width="1.2">
          <path d="M30 40 H90 L84 92 H36 Z" />
          <path d="M46 40 C46 26 74 26 74 40" />
          <path d="M60 56 L67 66 L60 76 L53 66 Z" />
        </g>
      </svg>
      <h3 class="ledger__empty-title">Nothing bought yet</h3>
      <p class="ledger__empty-text">{{ displayName(playerName) }} has not spent any L-Points in the shop.</p>
    </div>

    <ol v-else class="ledger__list">
      <li v-for="purchase in purchases" :key="purchase.id" class="ledger__entry">
        <div class="ledger__date">
          <span class="ledger__date-day">{{ dateParts(purchase.date).day }}</span>
          <span class="ledger__date-month">{{ dateParts(purchase.date).month }}</span>
          <span class="ledger__date-year">{{ dateParts(purchase.date).year }}</span>
        </div>

        <div class="ledger__body">
          <div class="ledger__head">
            <div class="ledger__identity">
              <img
                v-if="setIcons[normalizeSet(purchase.set)]"
                :src="setIcons[normalizeSet(purchase.set)]"
                :alt="`${purchase.set_name || purchase.set} set symbol`"
                class="ledger__set-icon"
                loading="lazy"
                decoding="async"
              >
              <div>
                <h3 class="ledger__name">{{ purchase.name }}</h3>
                <p v-if="purchase.set_name || purchase.set" class="ledger__set">
                  {{ purchase.set_name }}
                  <span v-if="purchase.set" class="ledger__set-code">{{ purchase.set.toUpperCase() }}</span>
                </p>
              </div>
            </div>

            <div class="ledger__price">
              <span class="ledger__cost">{{ fmtNumber(purchase.cost) }} <small>L-Pts</small></span>
              <span v-if="purchase.priceEuro > 0" class="ledger__euro">{{ fmtEuro(purchase.priceEuro) }}</span>
            </div>
          </div>

          <ul v-if="purchase.cards.length > 0" class="ledger__cards">
            <li v-for="card in sortedCards(purchase)" :key="`${purchase.id}-${card}`" class="ledger__card">
              <a
                :href="cardScryfallUrl(purchase, card) || undefined"
                :target="cardScryfallUrl(purchase, card) ? '_blank' : undefined"
                :rel="cardScryfallUrl(purchase, card) ? 'noopener noreferrer' : undefined"
                class="ledger__card-link"
                :title="card"
              >
                <img
                  v-if="cardInfo(purchase, card)?.imageUrl"
                  :src="cardInfo(purchase, card)?.imageUrl"
                  :alt="card"
                  class="ledger__card-img"
                  loading="lazy"
                  decoding="async"
                >
                <span v-else class="ledger__card-plate">{{ card }}</span>
              </a>
            </li>
          </ul>
        </div>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import { fetchCardsByIdentifiers, fetchSetByCode, getCardImageUrl } from '~/services/scryfallService'
import type { LoosterCardPrinting, LoosterPurchaseRecord } from '~/utils/loosterPurchases'

const { displayName } = usePlayerNames()

type ShopHistoryPurchase = LoosterPurchaseRecord & { cardPrintings?: LoosterCardPrinting[] }

type CardInfo = {
  imageUrl: string
  scryfallUrl: string
  rarity: string
}

const props = withDefaults(defineProps<{
  playerName: string
  purchases?: ShopHistoryPurchase[]
  loading?: boolean
  error?: string
}>(), {
  purchases: () => [],
  loading: false,
  error: '',
})

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const RARITY_ORDER = ['mythic', 'rare', 'uncommon', 'common', 'special', 'bonus']

const cardInfos = ref<Record<string, CardInfo>>({})
const setIcons = ref<Record<string, string>>({})

const summary = computed(() => ({
  count: props.purchases.length,
  points: props.purchases.reduce((sum, purchase) => sum + (purchase.cost || 0), 0),
  euro: props.purchases.reduce((sum, purchase) => sum + (purchase.priceEuro || 0), 0),
  cards: props.purchases.reduce((sum, purchase) => sum + purchase.cards.length, 0),
}))

function normalizeSet(code: string | undefined) {
  return (code ?? '').trim().toLowerCase()
}

function cardSetCode(purchase: ShopHistoryPurchase, card: string) {
  const printing = purchase.cardPrintings?.find((entry) => entry.name.trim().toLowerCase() === card.trim().toLowerCase())
  return normalizeSet(printing?.setCode || purchase.set)
}

// Matches the key scryfallService uses for its identifier lookups.
function cardKey(setCode: string, card: string) {
  const name = card.trim().toLowerCase()
  return setCode ? `${setCode}::${name}` : name
}

function cardInfo(purchase: ShopHistoryPurchase, card: string) {
  return cardInfos.value[cardKey(cardSetCode(purchase, card), card)]
}

function cardScryfallUrl(purchase: ShopHistoryPurchase, card: string) {
  const printing = purchase.cardPrintings?.find((entry) => entry.name.trim().toLowerCase() === card.trim().toLowerCase())
  return printing?.scryfallUrl || cardInfo(purchase, card)?.scryfallUrl || ''
}

function rarityRank(rarity: string | undefined) {
  const index = RARITY_ORDER.indexOf(rarity ?? '')
  return index === -1 ? RARITY_ORDER.length : index
}

function sortedCards(purchase: ShopHistoryPurchase) {
  return [...purchase.cards].sort((left, right) =>
    rarityRank(cardInfo(purchase, left)?.rarity) - rarityRank(cardInfo(purchase, right)?.rarity)
    || left.localeCompare(right),
  )
}

function dateParts(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  if (!match) return { day: '—', month: '', year: '' }
  return { day: match[3], month: MONTHS[Number(match[2]) - 1] ?? '', year: match[1] }
}

function fmtNumber(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '')
}

function fmtEuro(value: number) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(value)
}

async function loadCardImages(purchases: ShopHistoryPurchase[]) {
  const identifiers = new Map<string, { name: string, setCode: string }>()
  for (const purchase of purchases) {
    for (const card of purchase.cards) {
      const setCode = cardSetCode(purchase, card)
      const key = cardKey(setCode, card)
      if (!cardInfos.value[key]) identifiers.set(key, { name: card, setCode })
    }
  }
  if (identifiers.size === 0) return

  const cards = await fetchCardsByIdentifiers([...identifiers.values()])
  const next = { ...cardInfos.value }
  for (const [key] of identifiers) {
    const card = cards.get(key)
    if (!card) continue
    next[key] = {
      imageUrl: getCardImageUrl(card, 'normal') ?? getCardImageUrl(card, 'small') ?? '',
      scryfallUrl: card.scryfall_uri ?? '',
      rarity: card.rarity ?? '',
    }
  }
  cardInfos.value = next
}

async function loadSetIcons(purchases: ShopHistoryPurchase[]) {
  const codes = [...new Set(purchases.map((purchase) => normalizeSet(purchase.set)).filter(Boolean))]
    .filter((code) => !setIcons.value[code])
  if (codes.length === 0) return

  const sets = await Promise.all(codes.map(async (code) => [code, await fetchSetByCode(code)] as const))
  const next = { ...setIcons.value }
  for (const [code, set] of sets) {
    if (set?.icon_svg_uri) next[code] = set.icon_svg_uri
  }
  setIcons.value = next
}

watch(
  () => props.purchases,
  (purchases) => {
    if (!import.meta.client || purchases.length === 0) return
    loadCardImages(purchases).catch((error) => console.warn('[shop history] card images failed', error))
    loadSetIcons(purchases).catch((error) => console.warn('[shop history] set icons failed', error))
  },
  { immediate: true },
)
</script>

<style lang="scss" scoped>
.ledger {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;

  &__header {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: $spacing-4;
    padding-bottom: $spacing-3;
    border-bottom: 1px solid $border-color;
  }

  &__eyebrow {
    @include ui-label(0.68rem);
    letter-spacing: 0.24em;
    color: $color-text-muted;
  }

  &__title {
    font-size: $font-size-2xl;
  }

  &__summary {
    display: flex;
    gap: 1px;
    background: $border-color;
  }

  &__summary-item {
    min-width: 6rem;
    padding: $spacing-2 $spacing-3;
    background: $color-bg-card;
    text-align: center;

    dt {
      @include ui-label(0.62rem);
      color: $color-text-muted;
    }

    dd {
      font-family: $font-family-ui;
      font-size: $font-size-lg;
      font-weight: $font-weight-semibold;
      color: $color-accent;
      font-variant-numeric: tabular-nums;
    }
  }

  &__status {
    padding: $spacing-6;
    text-align: center;
    color: $color-text-muted;
    font-size: $font-size-sm;

    &--error {
      color: $color-primary-light;
    }
  }

  &__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-2;
    padding: $spacing-12 $spacing-6;
    background:
      radial-gradient(60% 80% at 50% 0%, rgba($color-accent, 0.06), transparent 70%),
      $color-bg-card;
    text-align: center;
  }

  &__empty-sigil {
    width: 96px;
    height: 96px;
    color: rgba($color-accent, 0.6);
  }

  &__empty-title {
    font-size: $font-size-lg;
  }

  &__empty-text {
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  // Ledger entries hang off a thin gilt spine on the left.
  &__list {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: $spacing-3;
    list-style: none;
    margin: 0;
    padding: 0;

    &::before {
      content: '';
      position: absolute;
      top: 0;
      bottom: 0;
      left: 2.75rem;
      width: 1px;
      background: linear-gradient(180deg, rgba($color-accent, 0.4), rgba($color-accent, 0.05));
    }
  }

  &__entry {
    position: relative;
    display: grid;
    grid-template-columns: 5.5rem minmax(0, 1fr);
    gap: $spacing-4;
  }

  &__date {
    position: relative;
    z-index: 1;
    align-self: start;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: $spacing-2 0;
    background: $color-bg;
    line-height: 1.05;
  }

  &__date-day {
    font-family: $font-family-display;
    font-size: 1.6rem;
    font-weight: $font-weight-semibold;
    color: $color-accent;
  }

  &__date-month {
    @include ui-label(0.66rem);
    color: $color-text;
  }

  &__date-year {
    font-size: $font-size-xs;
    color: $color-text-muted;
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: $spacing-3;
    min-width: 0;
    padding: $spacing-3 $spacing-4;
    background: $color-bg-card;
  }

  &__head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: $spacing-4;
    flex-wrap: wrap;
  }

  &__identity {
    display: flex;
    align-items: center;
    gap: $spacing-3;
    min-width: 0;
  }

  &__set-icon {
    width: 28px;
    height: 28px;
    // Scryfall set symbols are black SVGs: tint them gold.
    filter: invert(78%) sepia(38%) saturate(620%) hue-rotate(345deg) brightness(95%);
    flex-shrink: 0;
  }

  &__name {
    margin: 0;
    font-size: $font-size-base;
    color: $color-text;
  }

  &__set {
    margin: 0;
    font-size: $font-size-sm;
    color: $color-text-muted;
  }

  &__set-code {
    margin-left: $spacing-1;
    @include ui-label(0.62rem);
    color: rgba($color-accent, 0.75);
  }

  &__price {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    line-height: 1.15;
  }

  &__cost {
    font-family: $font-family-ui;
    font-size: $font-size-lg;
    font-weight: $font-weight-semibold;
    color: $color-primary-light;
    font-variant-numeric: tabular-nums;

    small {
      font-size: 0.65rem;
      letter-spacing: 0.1em;
      color: $color-text-muted;
    }
  }

  &__euro {
    font-size: $font-size-xs;
    color: $color-text-muted;
  }

  &__cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: $spacing-2;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  &__card {
    aspect-ratio: 63 / 88;
  }

  &__card-link {
    display: block;
    height: 100%;
    transition: transform $transition-fast, filter $transition-fast;
    filter: brightness(0.9);

    &:hover {
      transform: translateY(-3px) scale(1.04);
      filter: brightness(1.05);
    }
  }

  &__card-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 4.5% / 3.2%;
    box-shadow: 0 6px 16px -6px rgba(0, 0, 0, 0.9);
  }

  &__card-plate {
    display: flex;
    align-items: flex-end;
    height: 100%;
    padding: $spacing-2;
    background: $color-bg-elevated;
    font-size: $font-size-xs;
    color: $color-text-muted;
    word-break: break-word;
  }
}

@media (max-width: $breakpoint-sm) {
  .ledger__summary {
    width: 100%;
  }

  .ledger__summary-item {
    flex: 1;
    min-width: 0;
  }

  .ledger__list::before {
    display: none;
  }

  .ledger__entry {
    grid-template-columns: 1fr;
    gap: $spacing-1;
  }

  .ledger__date {
    flex-direction: row;
    align-items: baseline;
    gap: $spacing-2;
    background: none;
    padding: 0;
  }

  .ledger__date-day {
    font-size: 1.1rem;
  }
}
</style>
