<template>
  <Teleport to="body">
    <Transition name="deck-stats">
      <div v-if="open" class="deck-stats" @mousedown.self="emit('close')">
        <section ref="panel" class="deck-stats__panel" role="dialog" aria-modal="true" aria-labelledby="deck-stats-title" tabindex="-1">
          <span class="deck-stats__corner deck-stats__corner--tl" aria-hidden="true" />
          <span class="deck-stats__corner deck-stats__corner--tr" aria-hidden="true" />
          <span class="deck-stats__corner deck-stats__corner--bl" aria-hidden="true" />
          <span class="deck-stats__corner deck-stats__corner--br" aria-hidden="true" />
          <button type="button" class="deck-stats__close" aria-label="Close" @click="emit('close')">×</button>

          <div ref="scroller" class="deck-stats__scroll">
            <header class="deck-stats__head">
              <p class="deck-stats__eyebrow">Deck stats</p>
              <h2 id="deck-stats-title" class="deck-stats__title">{{ deckDisplayName(deck) }}</h2>
              <p class="deck-stats__note">{{ countLabel(stats.size, 'card') }} to draw from, without the commander and the Maybeboard</p>
            </header>

            <!-- The test hand, fanned out like the opening hand at the table. -->
            <section v-if="hand.length" class="deck-stats__hand" aria-label="Test hand">
              <ul :key="handNumber" class="deck-stats__fan">
                <li v-for="slot in fan" :key="slot.index" class="deck-stats__slot" :style="slot.style" tabindex="0">
                  <span class="deck-stats__card">
                    <img v-if="slot.card.entry?.imageUrl" :src="slot.card.entry.imageUrl" :alt="slot.card.name" draggable="false" />
                    <span v-else class="deck-stats__plate">{{ slot.card.name }}</span>
                  </span>
                </li>
              </ul>
              <p class="deck-stats__hand-note" aria-live="polite">{{ handNote }}</p>
            </section>

            <dl class="deck-stats__tiles">
              <div class="deck-stats__tile">
                <dt>Average mana value</dt>
                <dd>{{ stats.averageManaValue === null ? '–' : stats.averageManaValue.toFixed(2) }}</dd>
                <dd class="deck-stats__tile-note">without lands</dd>
              </div>
              <div class="deck-stats__tile">
                <dt>Lands</dt>
                <dd>{{ stats.lands }}</dd>
                <dd class="deck-stats__tile-note">{{ percent(stats.size ? stats.lands / stats.size : 0) }} of the cards</dd>
              </div>
              <div class="deck-stats__tile">
                <dt>Lands in the opening hand</dt>
                <dd>{{ averageHandLands.toFixed(1) }}</dd>
                <dd class="deck-stats__tile-note">on average</dd>
              </div>
              <div class="deck-stats__tile">
                <dt>Keepable hands</dt>
                <dd>{{ percent(keepableChance) }}</dd>
                <dd class="deck-stats__tile-note">{{ KEEPABLE_LANDS.min }} to {{ KEEPABLE_LANDS.max }} lands</dd>
              </div>
            </dl>

            <div class="deck-stats__charts">
              <section class="deck-stats__chart" aria-labelledby="deck-stats-curve">
                <h3 id="deck-stats-curve">Mana curve</h3>
                <ol class="deck-stats__columns">
                  <li
                    v-for="bar in stats.curve"
                    :key="bar.label"
                    class="deck-stats__column"
                    tabindex="0"
                    :aria-label="`Mana value ${bar.label}: ${countLabel(bar.count, 'card')}`"
                    @mouseenter="curveBar = bar"
                    @mouseleave="curveBar = null"
                    @focus="curveBar = bar"
                    @blur="curveBar = null"
                  >
                    <span class="deck-stats__column-plot">
                      <span class="deck-stats__value">{{ bar.count || '' }}</span>
                      <span class="deck-stats__column-bar" :style="{ '--share': bar.count / curveTop }" />
                    </span>
                    <span class="deck-stats__tick">{{ bar.label }}</span>
                  </li>
                </ol>
                <p class="deck-stats__detail">
                  <template v-if="curveBar"><strong>{{ countLabel(curveBar.count, 'card') }}</strong> with mana value {{ curveBar.label }}{{ cardNames(curveBar) }}</template>
                  <template v-else>Cards per mana value, without lands. Point at a bar to see its cards.</template>
                </p>
              </section>

              <section class="deck-stats__chart" aria-labelledby="deck-stats-odds">
                <h3 id="deck-stats-odds">Lands in your opening hand</h3>
                <ol class="deck-stats__columns">
                  <li
                    v-for="(chance, count) in stats.landOdds"
                    :key="count"
                    class="deck-stats__column"
                    tabindex="0"
                    :aria-label="`${countLabel(count, 'land')}: ${percent(chance)}`"
                    @mouseenter="oddsColumn = count"
                    @mouseleave="oddsColumn = null"
                    @focus="oddsColumn = count"
                    @blur="oddsColumn = null"
                  >
                    <span class="deck-stats__column-plot">
                      <span class="deck-stats__value">{{ percent(chance) }}</span>
                      <span class="deck-stats__column-bar" :style="{ '--share': chance / oddsTop }" />
                    </span>
                    <span class="deck-stats__tick">{{ count }}</span>
                  </li>
                </ol>
                <p class="deck-stats__detail">
                  <template v-if="oddsColumn !== null"><strong>{{ percent(stats.landOdds[oddsColumn] ?? 0) }}</strong> of opening hands have exactly {{ countLabel(oddsColumn, 'land') }}, {{ percent(atLeast(oddsColumn)) }} have {{ oddsColumn }} or more.</template>
                  <template v-else>Chance of each number of lands among the first {{ OPENING_HAND_SIZE }} cards.</template>
                </p>
              </section>

              <section class="deck-stats__chart" aria-labelledby="deck-stats-types">
                <h3 id="deck-stats-types">Card types</h3>
                <ul class="deck-stats__rows">
                  <li
                    v-for="bar in stats.types"
                    :key="bar.label"
                    class="deck-stats__row"
                    tabindex="0"
                    :aria-label="`${bar.label}: ${countLabel(bar.count, 'card')}`"
                    @mouseenter="typeBar = bar"
                    @mouseleave="typeBar = null"
                    @focus="typeBar = bar"
                    @blur="typeBar = null"
                  >
                    <span class="deck-stats__row-label">{{ bar.label }}</span>
                    <span class="deck-stats__track"><span class="deck-stats__row-bar" :style="{ width: barSize(bar.count, typesTop) }" /></span>
                    <span class="deck-stats__value">{{ bar.count }}</span>
                  </li>
                </ul>
                <p class="deck-stats__detail">
                  <template v-if="typeBar"><strong>{{ countLabel(typeBar.count, 'card') }}</strong> in {{ typeBar.label }}{{ cardNames(typeBar) }}</template>
                  <template v-else>Each card counts once, by its main type. Point at a bar to see its cards.</template>
                </p>
              </section>

              <section v-if="stats.colors.length" class="deck-stats__chart" aria-labelledby="deck-stats-colors">
                <h3 id="deck-stats-colors">Colours: needed and made</h3>
                <p class="deck-stats__legend" aria-hidden="true">
                  <span class="deck-stats__key">Share of the mana symbols</span>
                  <span class="deck-stats__key deck-stats__key--lands">Share of the lands that make it</span>
                </p>
                <ul class="deck-stats__rows">
                  <li
                    v-for="row in stats.colors"
                    :key="row.color"
                    class="deck-stats__color"
                    :title="`${MAGIC_COLOR_NAMES[row.color]}: ${countLabel(row.symbols, 'mana symbol')}, ${countLabel(row.lands, 'land')} of ${stats.lands}`"
                  >
                    <img :src="manaSymbolUrl(row.color)" :alt="MAGIC_COLOR_NAMES[row.color]" class="deck-stats__symbol" draggable="false" />
                    <span class="deck-stats__pair">
                      <span class="deck-stats__track"><span class="deck-stats__row-bar" :style="{ width: barSize(row.symbolShare, 1) }" /></span>
                      <span class="deck-stats__value">{{ percent(row.symbolShare) }} <small>{{ countLabel(row.symbols, 'symbol') }}</small></span>
                      <span class="deck-stats__track"><span class="deck-stats__row-bar deck-stats__row-bar--lands" :style="{ width: barSize(row.landShare, 1) }" /></span>
                      <span class="deck-stats__value">{{ percent(row.landShare) }} <small>{{ countLabel(row.lands, 'land') }}</small></span>
                    </span>
                  </li>
                </ul>
                <p class="deck-stats__detail">
                  A land that makes several colours counts for each. Mana from other cards is not counted.
                  <template v-if="stats.withoutCost">{{ countLabel(stats.withoutCost, 'two-faced card') }} left out: the mana cost is not on file.</template>
                </p>
                <div v-if="stats.colors.length > 1" class="deck-stats__adjust">
                  <button
                    type="button"
                    class="deck-stats__adjust-button"
                    :disabled="!basicLands"
                    :title="adjustTitle"
                    @click="adjustBasicLands"
                  >
                    Auto adjust basic lands
                  </button>
                  <button v-if="cardsBefore" type="button" class="deck-stats__undo" @click="undoAdjust">Undo</button>
                  <p v-if="adjustNote" ref="adjustNoteLine" class="deck-stats__adjust-note" role="status">{{ adjustNote }}</p>
                </div>
              </section>
            </div>

            <p v-if="stats.unknown" class="deck-stats__missing">
              No card data for {{ countLabel(stats.unknown, 'card') }}: missing from the mana curve, types and colours.
            </p>
          </div>

          <footer class="deck-stats__foot">
            <p class="deck-stats__hint">{{ OPENING_HAND_SIZE }} random cards, like your opening hand at the table.</p>
            <button type="button" class="deck-stats__draw" :disabled="!stats.size" @click="drawHand">
              {{ hand.length ? 'Draw another hand' : 'Draw test hand' }}
            </button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { deckDisplayName, manaSymbolUrl, type CardpoolDeck, type CardpoolEntry, type DeckCard } from '~/utils/cardpool'
import { MAGIC_COLOR_NAMES } from '~/utils/commanderColors'
import {
  buildDeckStats,
  deckLibrary,
  drawOpeningHand,
  KEEPABLE_LANDS,
  OPENING_HAND_SIZE,
  planBasicLands,
  type DeckStatsBar,
  type LibraryCard,
} from '~/utils/deckStats'

const props = defineProps<{
  open: boolean
  deck: CardpoolDeck
  /** The cardpool by card key, in the skins of this deck. */
  entries: Map<string, CardpoolEntry>
}>()
const emit = defineEmits<{
  close: []
  /** The deck's cards with other basic lands. */
  update: [cards: DeckCard[]]
}>()

const { question } = useConfirmDialog()

const panel = ref<HTMLElement | null>(null)
const scroller = ref<HTMLElement | null>(null)

const stats = computed(() => buildDeckStats(props.deck, props.entries))
const curveTop = computed(() => Math.max(1, ...stats.value.curve.map((bar) => bar.count)))
const typesTop = computed(() => Math.max(1, ...stats.value.types.map((bar) => bar.count)))
const oddsTop = computed(() => Math.max(...stats.value.landOdds))
const averageHandLands = computed(() => stats.value.landOdds.reduce((sum, chance, count) => sum + chance * count, 0))
const keepableChance = computed(() => stats.value.landOdds
  .slice(KEEPABLE_LANDS.min, KEEPABLE_LANDS.max + 1)
  .reduce((sum, chance) => sum + chance, 0))
const atLeast = (count: number) => stats.value.landOdds.slice(count).reduce((sum, chance) => sum + chance, 0)

// The bar under the pointer (or focused): the line below its chart tells more about it.
const curveBar = ref<DeckStatsBar | null>(null)
const typeBar = ref<DeckStatsBar | null>(null)
const oddsColumn = ref<number | null>(null)

function countLabel(count: number, one: string) {
  return `${count} ${one}${count === 1 ? '' : 's'}`
}

function percent(share: number) {
  const value = share * 100
  // A rare hand is not an impossible one.
  if (value > 0 && value < 1) return '<1%'
  return `${Math.round(value)}%`
}

function barSize(value: number, top: number) {
  return `${(value / top * 100).toFixed(1)}%`
}

const NAMES_SHOWN = 12
function cardNames(bar: DeckStatsBar) {
  if (!bar.cards.length) return ''
  const more = bar.cards.length - NAMES_SHOWN
  return `: ${bar.cards.slice(0, NAMES_SHOWN).join(', ')}${more > 0 ? ` and ${more} more` : ''}`
}

// ── Basic lands ──────────────────────────────────────────────────────────────

/** Without the data of more than a few cards, their colours would be missing from the count. */
const tooManyUnknown = computed(() => stats.value.unknown * 20 > stats.value.size)
const basicLands = computed(() => (props.open && !tooManyUnknown.value ? planBasicLands(props.deck, props.entries) : null))
const adjustTitle = computed(() => {
  if (tooManyUnknown.value) return `Not possible yet: no card data for ${countLabel(stats.value.unknown, 'card')}`
  return basicLands.value
    ? 'Same number of basic lands, dealt out by the mana symbols, with enough of each colour for your opening hand'
    : 'This deck has no basic lands to adjust'
})
const adjustNote = ref('')
const adjustNoteLine = ref<HTMLElement | null>(null)
// It appears at the end of the popup, often just out of sight.
watch(adjustNote, () => adjustNoteLine.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), { flush: 'post' })
/** The deck's cards before the basic lands were adjusted, for Undo. */
const cardsBefore = shallowRef<DeckCard[] | null>(null)

function adjustBasicLands() {
  const plan = basicLands.value
  if (!plan) return
  const chances = plan.chances.map(({ color, chance }) => `${MAGIC_COLOR_NAMES[color].toLowerCase()} ${percent(chance)}`).join(', ')
  const odds = `Chance of a land for each colour in the opening hand: ${chances}.`
  if (!plan.changes.length) {
    adjustNote.value = `The basic lands already fit. ${odds}`
    return
  }
  adjustNote.value = `${plan.changes.map(({ name, from, to }) => `${name} ${from} → ${to}`).join(', ')}. ${odds}`
  cardsBefore.value = props.deck.cards
  emit('update', plan.cards)
}

function undoAdjust() {
  if (!cardsBefore.value) return
  emit('update', cardsBefore.value)
  cardsBefore.value = null
  adjustNote.value = ''
}

// ── Test hands ───────────────────────────────────────────────────────────────

const hand = shallowRef<LibraryCard[]>([])
/** Counts up with every hand, so each one is dealt anew. */
const handNumber = ref(0)

function drawHand() {
  hand.value = drawOpeningHand(deckLibrary(props.deck, props.entries).cards)
  handNumber.value++
  void nextTick(() => scroller.value?.scrollTo({ top: 0, behavior: 'smooth' }))
}

// The same shallow arc as the opening hand in pages/play/table/[id].vue.
const fan = computed(() => hand.value.map((card, index) => {
  const count = hand.value.length
  const spread = Math.min(16, count * 2.5)
  const t = count > 1 ? (index - (count - 1) / 2) / ((count - 1) / 2) : 0
  return {
    card,
    index,
    style: {
      '--angle': `${(t * spread * 0.6).toFixed(2)}deg`,
      '--drop': (t * t * spread / 16 * 0.1).toFixed(3),
      '--deal': `${index * 55}ms`,
    },
  }
}))

const handNote = computed(() => {
  const lands = hand.value.filter((card) => card.land).length
  const values = hand.value.flatMap((card) => (card.land || card.entry?.manaValue === undefined ? [] : [card.entry.manaValue]))
  const average = values.length ? `, the rest costs ${(values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)} mana on average` : ''
  return `${countLabel(lands, 'land')}${average}`
})

// ── Opening and closing ──────────────────────────────────────────────────────

useScrollLock(() => props.open)

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !event.defaultPrevented && !question.value) emit('close')
}

watch(() => props.open, (open) => {
  if (!import.meta.client) return
  if (open) {
    hand.value = []
    adjustNote.value = ''
    cardsBefore.value = null
    curveBar.value = typeBar.value = oddsColumn.value = null
    document.addEventListener('keydown', onKeydown)
    void nextTick(() => panel.value?.focus())
  } else {
    document.removeEventListener('keydown', onKeydown)
  }
}, { immediate: true })
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<style lang="scss" scoped>
// Checked against the popup's dark ground, also for colour-blind readers.
$bar-color: #c98d34;
$bar-lands-color: #4a8fdc;

.deck-stats {
  @include dialog-backdrop;
}

.deck-stats__panel {
  @include dialog-panel;
}

.deck-stats__corner {
  @include dialog-corner;
}

.deck-stats__close {
  @include dialog-close;
}

.deck-stats__scroll {
  flex: 1 1 auto;
  min-height: 0;
  margin: 36px 14px 0 0;
  padding: 0 calc(#{$spacing-8} - 14px) $spacing-6 $spacing-8;
  overflow: hidden auto;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

.deck-stats__head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  margin-bottom: $spacing-6;
  text-align: center;
}

.deck-stats__eyebrow {
  @include ui-label;
  color: $color-accent;
  letter-spacing: 0.2em;
}

.deck-stats__title {
  margin: 0;
  color: $color-text;
  font-family: $font-family-ornament;
  font-size: $font-size-3xl;
  font-weight: normal;
}

.deck-stats__note,
.deck-stats__hand-note {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

// ── Test hand ────────────────────────────────────────────────────────────────

.deck-stats__hand {
  --card-w: 124px;
  margin-bottom: $spacing-6;
  text-align: center;
}

.deck-stats__fan {
  display: flex;
  justify-content: center;
  margin: 0;
  // Room above for the card under the pointer, below for the lower outer cards.
  padding: calc(var(--card-w) * 0.62) 0 calc(var(--card-w) * 0.22);
  list-style: none;
}

.deck-stats__slot {
  position: relative;
  flex: 0 0 auto;
  margin-inline: calc(var(--card-w) * -0.04);
  transform: translateY(calc(var(--card-w) * var(--drop))) rotate(var(--angle));
  transform-origin: 50% 120%;
  outline: none;
  animation: deck-stats-deal 320ms cubic-bezier(0.2, 0.8, 0.3, 1) var(--deal) backwards;

  // Straighten, rise and grow so the whole card can be read.
  &:is(:hover, :focus) {
    z-index: 5;

    > .deck-stats__card {
      transform: rotate(calc(var(--angle) * -1)) scale(1.55);
      box-shadow: 0 0 0 1px rgba($color-accent, 0.9), 0 18px 30px -8px rgba(0, 0, 0, 0.95);
    }
  }
}

.deck-stats__card {
  display: block;
  width: var(--card-w);
  height: calc(var(--card-w) * 1.397);
  border-radius: calc(var(--card-w) * 0.05);
  overflow: hidden;
  background: #0d0c0a;
  box-shadow: 0 12px 26px -8px rgba(0, 0, 0, 0.95), 0 0 0 1px rgba(0, 0, 0, 0.7);
  transform-origin: 50% 100%;
  transition: transform $transition-base, box-shadow $transition-fast;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    user-select: none;
  }
}

.deck-stats__plate {
  display: grid;
  place-items: center;
  height: 100%;
  padding: 8%;
  border: 1px solid rgba($color-accent, 0.55);
  border-radius: inherit;
  color: $color-accent-light;
  font-size: $font-size-xs;
  overflow-wrap: anywhere;
}

@keyframes deck-stats-deal {
  from {
    opacity: 0;
    transform: translateY(calc(var(--card-w) * 0.7)) rotate(0deg);
  }
}

// ── Numbers ──────────────────────────────────────────────────────────────────

.deck-stats__tiles {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  margin: 0 0 $spacing-6;
  border: 1px solid $border-color;
  background: $border-color;
}

.deck-stats__tile {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: $spacing-3 $spacing-4;
  background: #0e0c0a;

  dt {
    color: $color-text-muted;
    font-size: $font-size-xs;
  }

  dd {
    margin: 0;
    color: $color-text;
    font-size: $font-size-2xl;
    font-weight: $font-weight-semibold;
    line-height: 1.2;
  }

  .deck-stats__tile-note {
    color: $color-text-muted;
    font-size: $font-size-xs;
    font-weight: $font-weight-normal;
  }
}

// ── Charts ───────────────────────────────────────────────────────────────────

.deck-stats__charts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: $spacing-8;
}

.deck-stats__chart {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  min-width: 0;

  h3 {
    margin: 0;
    color: $color-text;
    font-size: $font-size-base;
    font-weight: $font-weight-semibold;
  }
}

.deck-stats__columns,
.deck-stats__rows {
  margin: 0;
  padding: 0;
  list-style: none;
}

.deck-stats__columns {
  display: flex;
}

// The whole column takes the pointer, not only its bar.
.deck-stats__column {
  flex: 1 1 0;
  min-width: 0;
  outline: none;
  text-align: center;

  &:is(:hover, :focus) .deck-stats__column-bar { filter: brightness(1.3); }
  &:focus-visible .deck-stats__tick { color: $color-accent-light; }
}

.deck-stats__column-plot {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  height: 150px;
  border-bottom: 1px solid rgba($color-text-muted, 0.4);
}

.deck-stats__column-bar {
  // Never squeezed, or the bars would lose their proportions: 20px stay free for the number above.
  flex: none;
  width: min(24px, 60%);
  height: calc((100% - 20px) * var(--share));
  border-radius: 4px 4px 0 0;
  background: $bar-color;
  transition: filter $transition-fast;
}

.deck-stats__value {
  flex: none;
  color: $color-text;
  font-size: $font-size-xs;
  font-variant-numeric: tabular-nums;
  line-height: 1.5;
  white-space: nowrap;

  small {
    color: $color-text-muted;
    font-size: inherit;
  }
}

.deck-stats__tick {
  display: block;
  padding-top: 4px;
  color: $color-text-muted;
  font-size: $font-size-xs;
  font-variant-numeric: tabular-nums;
}

.deck-stats__row {
  display: grid;
  grid-template-columns: 6.5rem 1fr 1.6rem;
  align-items: center;
  gap: $spacing-2;
  min-height: 24px;
  outline: none;

  &:is(:hover, :focus) .deck-stats__row-bar { filter: brightness(1.3); }
  &:focus-visible .deck-stats__row-label { color: $color-accent-light; }

  .deck-stats__value { text-align: right; }
}

.deck-stats__row-label {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.deck-stats__track {
  display: block;
  border-left: 1px solid rgba($color-text-muted, 0.4);
}

.deck-stats__row-bar {
  display: block;
  height: 14px;
  border-radius: 0 4px 4px 0;
  background: $bar-color;
  transition: filter $transition-fast;

  &--lands { background: $bar-lands-color; }
}

.deck-stats__color {
  display: grid;
  grid-template-columns: 22px 1fr;
  align-items: center;
  gap: $spacing-3;

  & + & { margin-top: $spacing-3; }
}

.deck-stats__symbol {
  width: 22px;
  height: 22px;
}

.deck-stats__pair {
  display: grid;
  grid-template-columns: 1fr 7.2rem;
  align-items: center;
  gap: 2px $spacing-2;

  .deck-stats__row-bar { height: 12px; }
}

.deck-stats__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px $spacing-4;
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.deck-stats__key::before {
  content: '';
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-right: 6px;
  border-radius: 2px;
  background: $bar-color;
}

.deck-stats__key--lands::before { background: $bar-lands-color; }

// Keeps its height, so the charts below stay put while the pointer moves over the bars.
.deck-stats__detail {
  min-height: 4.5em;
  color: $color-text-muted;
  font-size: $font-size-xs;
  line-height: 1.5;

  strong {
    color: $color-text;
    font-weight: $font-weight-semibold;
  }
}

.deck-stats__adjust {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2 $spacing-3;
}

.deck-stats__adjust-button {
  @include button-minor(0.68rem);
  padding: 8px $spacing-3;
}

.deck-stats__undo {
  padding: 4px;
  border: 0;
  background: transparent;
  color: $color-accent;
  font-size: $font-size-sm;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: var(--cursor-pointer, pointer);

  &:hover,
  &:focus-visible { color: $color-accent-light; }
}

.deck-stats__adjust-note {
  flex-basis: 100%;
  color: $color-text;
  font-size: $font-size-xs;
  line-height: 1.5;
  scroll-margin-bottom: $spacing-4;
}

.deck-stats__missing {
  margin-top: $spacing-4;
  color: $color-warning;
  font-size: $font-size-xs;
}

// ── Footer ───────────────────────────────────────────────────────────────────

.deck-stats__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3 $spacing-4;
  margin: 0 $spacing-8;
  padding: $spacing-4 0 $spacing-6;
  border-top: 1px solid $border-color;
}

.deck-stats__hint {
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.deck-stats__draw {
  @include button-major(0.74rem, 0.14em);
  padding: 10px $spacing-6;
}

// ── Motion ───────────────────────────────────────────────────────────────────

.deck-stats-enter-active,
.deck-stats-leave-active {
  transition: opacity 180ms ease;

  .deck-stats__panel { transition: transform 220ms ease; }
}

.deck-stats-enter-from,
.deck-stats-leave-to {
  opacity: 0;

  .deck-stats__panel { transform: translateY(12px) scale(0.985); }
}

@media (prefers-reduced-motion: reduce) {
  .deck-stats-enter-active .deck-stats__panel,
  .deck-stats-leave-active .deck-stats__panel,
  .deck-stats__card { transition: none; }

  .deck-stats__slot { animation: none; }
}

@media (max-width: $breakpoint-md) {
  .deck-stats {
    padding: 0;
    place-items: stretch;
  }

  .deck-stats__panel {
    width: 100%;
    height: 100vh;
    height: 100dvh;
    max-height: none;
  }

  .deck-stats__scroll { padding: 0 $spacing-2 $spacing-6 $spacing-4; }
  .deck-stats__foot { margin: 0 $spacing-4; }
  .deck-stats__tiles { grid-template-columns: repeat(2, 1fr); }
  .deck-stats__charts { grid-template-columns: minmax(0, 1fr); gap: $spacing-6; }

  // Seven cards across a phone: they overlap more.
  .deck-stats__hand { --card-w: min(124px, 19vw); }
  .deck-stats__slot { margin-inline: calc(var(--card-w) * -0.24); }
  .deck-stats__slot:is(:hover, :focus) > .deck-stats__card { transform: rotate(calc(var(--angle) * -1)) scale(1.9); }
  .deck-stats__fan { padding-top: calc(var(--card-w) * 1.3); }
}
</style>
