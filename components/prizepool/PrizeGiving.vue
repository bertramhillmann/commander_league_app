<template>
  <section v-if="!ceremony || !draft" class="pp-section">
    <header class="pp-head">
      <div>
        <h2 class="pp-title">Begin the prize-giving</h2>
        <p class="pp-text">
          First the draft: by rank, each player picks one item they can afford, or passes. Once nobody can afford anything, or everyone
          passes in a round, the rest is raffled, the most valuable item first. Every cent of budget left is a ticket.
        </p>
      </div>
    </header>
    <div v-if="obstacles.length" class="pp-note pp-note--warning">
      Still to do:
      <ul><li v-for="problem in obstacles" :key="problem">{{ problem }}</li></ul>
    </div>
    <p v-else class="pp-note pp-note--good">
      Everything is ready: {{ items.length }} items worth {{ formatCents(result.marketTotal) }}, prices of {{ formatDay(state.valuationDate) }}.
    </p>
    <div class="pp-tools">
      <button type="button" class="pp-btn pp-btn--major" :disabled="busy || obstacles.length > 0" @click="begin">Begin the prize-giving</button>
    </div>
  </section>

  <div v-else>
    <section class="pp-section">
      <header class="pp-head">
        <div>
          <h2 class="pp-title">{{ title }}</h2>
          <p class="pp-text">{{ formatCents(draft.given) }} given out, {{ formatCents(draft.available) }} left in {{ draft.left.length }} items. Prices of {{ formatDay(ceremony.valuationDate) }}.</p>
        </div>
        <div class="pp-tools">
          <button type="button" class="pp-btn" :disabled="busy || !undoable" @click="undo">Undo last move</button>
          <button type="button" class="pp-btn" @click="download">Download record</button>
          <button type="button" class="pp-btn pp-btn--danger" :disabled="busy" @click="reset">Give up</button>
        </div>
      </header>

      <template v-if="stage">
        <div class="raffle">
          <PrizepoolLotteryWheel ref="wheel" :tickets="stage.tickets" :names="nameOf" :colors="colors" :sound="sound" />
          <div class="raffle__side" aria-live="polite">
            <p class="pp-label">{{ held ? 'Winner' : 'Raffled now' }}</p>
            <template v-if="held">
              <p class="raffle__winner">{{ nameOf(held.player) }}</p>
              <p class="raffle__item">{{ labelOf(held.item) }}</p>
              <p class="pp-text">Ticket {{ (held.ticket + 1).toLocaleString('de-DE') }} of {{ ticketCount(held.tickets).toLocaleString('de-DE') }}. {{ formatCents(held.credits) }} of their budget is used up.</p>
              <button type="button" class="pp-btn pp-btn--major" @click="held = null">{{ draft.phase === 'lottery' ? 'Next item' : 'Finish' }}</button>
            </template>
            <template v-else-if="draft.next">
              <p class="raffle__item">{{ draft.next.label }}</p>
              <p class="pp-text">Worth {{ formatCents(itemValue(draft.next)) }}. The winner pays with their budget, at most what they have left.</p>
              <button type="button" class="pp-btn pp-btn--major" :disabled="busy" @click="raffle">{{ busy ? 'Spinning…' : 'Spin the wheel' }}</button>
              <label class="raffle__sound"><input v-model="sound" type="checkbox"> Sound</label>
            </template>
          </div>
        </div>
        <p v-if="!held" class="pp-text">
          {{ draft.lotteryReason === 'empty-round' ? 'Everyone passed for a whole round.' : draft.lotteryReason === 'unaffordable' ? 'Nobody can afford any of the items left.' : '' }}
        </p>
      </template>

      <template v-else-if="draft.player">
        <div class="turn">
          <PlayersPlayerPortrait :name="draft.player.name" :size="72" />
          <div class="turn__text">
            <p class="pp-label">Round {{ draft.round }} · turn {{ draft.turn }}</p>
            <p class="turn__name">{{ nameOf(draft.player.id) }}</p>
            <p class="pp-text">{{ formatCents(draft.player.remaining) }} left · can afford {{ affordable }} of {{ draft.left.length }} items</p>
          </div>
          <button type="button" class="pp-btn" :disabled="busy" @click="pass">Pass</button>
        </div>
        <div class="pp-tools">
          <input v-model="search" type="search" class="pp-input pp-input--auto" placeholder="Find an item…" aria-label="Find an item">
          <label class="raffle__sound"><input v-model="onlyAffordable" type="checkbox"> Only what they can afford</label>
        </div>
        <ul class="shelf">
          <li v-for="entry in shelf" :key="entry.item.key">
            <button type="button" class="shelf__item" :disabled="busy || itemValue(entry.item) > draft.player.remaining" @click="pick(entry.item)">
              <span>{{ entry.item.label }}<span v-if="entry.count > 1" class="shelf__count"> × {{ entry.count }}</span></span>
              <strong>{{ formatCents(itemValue(entry.item)) }}</strong>
            </button>
          </li>
        </ul>
        <p v-if="!shelf.length" class="pp-empty">No item matches.</p>
      </template>

      <p v-else-if="draft.phase === 'done'" class="pp-note pp-note--good">
        All {{ ceremony.items.length }} items have been given out.
        <template v-if="draft.ticketTotal">{{ formatCents(draft.ticketTotal) }} of the budgets was not used and lapses.</template>
      </p>
      <p v-else class="pp-note pp-note--warning">Items are left, but nobody has any budget for tickets. Decide together who gets them.</p>
    </section>

    <section class="pp-section">
      <header class="pp-head"><h2 class="pp-title">Order and budgets</h2></header>
      <UITableScroll label="Order and budgets">
        <table class="pp-table">
          <thead><tr><th class="is-num">Rank</th><th>Player</th><th class="is-num">Budget</th><th class="is-num">Used</th><th class="is-num">Left</th><th class="is-num">Tickets</th><th>Received</th></tr></thead>
          <tbody>
            <tr v-for="row in overview" :key="row.id" :class="{ 'is-now': row.id === draft.player?.id }">
              <td class="is-num">{{ row.rank }}</td>
              <td class="is-name">{{ nameOf(row.id) }}<span v-if="row.status !== 'active'" class="pp-sub">{{ PRIZE_POOL_STATUS_LABELS[row.status] }}</span></td>
              <td class="is-num">{{ formatCents(row.budget) }}</td>
              <td class="is-num">{{ formatCents(row.spent) }}</td>
              <td class="is-num is-strong">{{ formatCents(row.remaining) }}</td>
              <td class="is-num is-muted">{{ row.remaining > 0 && draft.ticketTotal ? formatShare(row.remaining / draft.ticketTotal) : '–' }}</td>
              <td class="received">{{ row.items.join(', ') || '–' }}<span v-if="row.received" class="pp-sub">worth {{ formatCents(row.received) }}</span></td>
            </tr>
          </tbody>
        </table>
      </UITableScroll>
    </section>

    <section v-if="ceremony.log.length" class="pp-section">
      <header class="pp-head"><h2 class="pp-title">Record</h2></header>
      <ol class="record">
        <li v-for="move in record" :key="move.number">
          <span class="record__number">{{ move.number }}</span>
          <span><strong>{{ nameOf(move.player) }}</strong> {{ describeMove(move) }}</span>
          <time class="record__time" :datetime="move.at">{{ leagueTimeOf(move.at) }}</time>
        </li>
      </ol>
    </section>
  </div>
</template>

<script setup lang="ts">
import { formatDay } from '~/utils/leagueTimeline'
import { itemValue, PRIZE_POOL_STATUS_LABELS, sumOf, type PrizePoolProductItem } from '~/utils/prizePoolCalc'
import type { PrizePoolAction, PrizePoolMove, PrizePoolTicket } from '~/utils/prizePoolDraft'
import { leagueTimeOf } from '~/utils/timeZone'

type LotteryMove = Extract<PrizePoolMove, { kind: 'lottery' }>

const { items, state, ceremony, draft, result, nameOf, colors, play, start } = usePrizePoolAdmin()
const { askConfirm } = useConfirmDialog()

const busy = ref(false)
const search = ref('')
const onlyAffordable = ref(false)
const sound = ref(true)
const wheel = ref<{ spin: (ticket: number) => Promise<void> } | null>(null)
/** The draw just made: the wheel keeps standing until the next item. */
const held = ref<LotteryMove | null>(null)

const obstacles = computed(() => [
  ...result.value.problems,
  ...(state.value.valuationDate ? [] : ['Choose the valuation day under “Market prices”.']),
])

const stage = computed(() => {
  if (held.value) return { tickets: held.value.tickets }
  return draft.value?.phase === 'lottery' ? { tickets: draft.value.tickets } : null
})
const title = computed(() => ({ draft: 'The draft', lottery: 'The lottery', done: 'The prize-giving is over', blocked: 'The prize-giving has stopped' }[draft.value!.phase]))

const labels = computed(() => new Map(ceremony.value?.items.map((item) => [item.id, item.label])))
const labelOf = (id: string) => labels.value.get(id) ?? ''
const ticketCount = (tickets: PrizePoolTicket[]) => sumOf(tickets.map((ticket) => ticket.credits))

const affordable = computed(() => draft.value!.left.filter((item) => itemValue(item) <= (draft.value!.player?.remaining ?? 0)).length)
/** What is left to pick, equal products as one entry. */
const shelf = computed(() => {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean)
  const entries = new Map<string, { item: PrizePoolProductItem, count: number }>()
  for (const item of draft.value!.left) {
    if (onlyAffordable.value && itemValue(item) > (draft.value!.player?.remaining ?? 0)) continue
    if (!words.every((word) => item.label.toLowerCase().includes(word))) continue
    const known = entries.get(item.key)
    if (known) known.count++
    else entries.set(item.key, { item, count: 1 })
  }
  return [...entries.values()]
})

const overview = computed(() => {
  const order = draft.value!.order
  // Those who waived are not in the order; they stand at the end.
  return [...order, ...draft.value!.rows.filter((row) => !order.includes(row))].map((row) => ({
    ...row,
    items: ceremony.value!.log.flatMap((move) => (move.kind !== 'skip' && move.player === row.id ? [labelOf(move.item)] : [])),
  }))
})

const record = computed(() => ceremony.value!.log.map((move, index) => ({ ...move, number: index + 1 })).reverse())
const undoable = computed(() => ceremony.value!.log.some((move) => !(move.kind === 'skip' && move.auto)))

function describeMove(move: PrizePoolMove) {
  if (move.kind === 'skip') return move.auto ? `cannot afford anything (round ${move.round})` : `passes (round ${move.round})`
  return move.kind === 'pick'
    ? `picks ${labelOf(move.item)} for ${formatCents(move.credits)}`
    : `wins ${labelOf(move.item)} with ticket ${(move.ticket + 1).toLocaleString('de-DE')} of ${ticketCount(move.tickets).toLocaleString('de-DE')}`
}

async function begin() {
  const confirmed = await askConfirm({
    title: 'Begin the prize-giving?',
    message: 'Items, prices, ranks and rules are fixed from now on. Every move is saved at once, so you can go on from another device.',
    confirmLabel: 'Begin',
  })
  if (!confirmed) return
  busy.value = true
  await start()
  busy.value = false
}

/** Makes a move; for the lottery the wheel spins before anything else shows the winner. */
async function move(action: PrizePoolAction | { kind: 'reset' }) {
  if (busy.value) return
  busy.value = true
  const next = await play(action)
  if (next) {
    const last = next.ceremony?.log.at(-1)
    if (action.kind === 'lottery' && last?.kind === 'lottery') {
      await wheel.value?.spin(last.ticket)
      held.value = last
    } else {
      held.value = null
    }
    state.value = next
    search.value = ''
  }
  busy.value = false
}

const raffle = () => move({ kind: 'lottery' })

async function pick(item: PrizePoolProductItem) {
  const player = draft.value!.player!
  const confirmed = await askConfirm({
    eyebrow: nameOf(player.id),
    title: item.label,
    message: `Costs ${formatCents(itemValue(item))}; ${formatCents(player.remaining - itemValue(item))} stays.`,
    confirmLabel: 'Pick',
  })
  if (confirmed) await move({ kind: 'pick', item: item.id })
}

async function pass() {
  const confirmed = await askConfirm({
    eyebrow: nameOf(draft.value!.player!.id),
    title: 'Pass this turn?',
    message: 'They keep their budget and can pick again in the next round. If everyone passes in a round, the lottery begins.',
    confirmLabel: 'Pass',
  })
  if (confirmed) await move({ kind: 'skip' })
}

async function undo() {
  const last = ceremony.value!.log.findLast((entry) => !(entry.kind === 'skip' && entry.auto))!
  const confirmed = await askConfirm({
    title: 'Undo the last move?',
    message: `${nameOf(last.player)} ${describeMove(last)}.`,
    confirmLabel: 'Undo',
    danger: last.kind === 'lottery',
  })
  if (confirmed) await move({ kind: 'undo' })
}

async function reset() {
  const confirmed = await askConfirm({
    title: 'Give up this prize-giving?',
    message: 'Prices, ranks and rules can be changed again, and it can begin anew.',
    notice: `All ${ceremony.value!.log.length} moves are deleted for good. Download the record first if you need it.`,
    confirmLabel: 'Delete all moves',
    danger: true,
  })
  if (confirmed) await move({ kind: 'reset' })
}

function download() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(ceremony.value, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `prize-giving-${ceremony.value!.startedAt.slice(0, 10)}.json`
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<style lang="scss" scoped src="~/assets/styles/prize-pool.scss"></style>
<style lang="scss" scoped>
.turn {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-4;
  padding: $spacing-4 $spacing-6;
  border: 1px solid rgba($color-accent, 0.35);
  background: radial-gradient(120% 100% at 0% 0%, rgba($color-accent, 0.1), transparent 60%), #0b0908;
}

.turn__text {
  flex: 1 1 14rem;
}

.turn__name,
.raffle__winner {
  color: $color-accent;
  font-family: $font-family-ornament;
  font-size: $font-size-4xl;
  line-height: 1.2;
}

.shelf {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr));
  gap: $spacing-2;
  padding: 0;
  list-style: none;
}

.shelf__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3;
  width: 100%;
  height: 100%;
  padding: $spacing-3 $spacing-4;
  border: 1px solid $border-color;
  background: #0b0908;
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;
  text-align: left;
  cursor: pointer;
  transition: border-color $transition-fast, background $transition-fast;

  strong {
    flex: none;
    color: $color-accent;
    font-variant-numeric: tabular-nums;
  }

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: $color-accent;
    background: #13100d;
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}

.shelf__count {
  color: $color-text-muted;
}

.raffle {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: $spacing-8;
  padding: $spacing-6;
  border: 1px solid rgba($color-accent, 0.25);
  background: radial-gradient(70% 90% at 25% 50%, rgba($color-primary-dark, 0.45), transparent 75%), #0b0908;
}

.raffle__side {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: $spacing-3;
}

.raffle__item {
  font-family: $font-family-ui;
  font-size: $font-size-2xl;
  line-height: 1.3;
}

.raffle__sound {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: $color-text-muted;
  font-size: $font-size-sm;
  cursor: pointer;

  input {
    accent-color: $color-accent;
  }
}

.received {
  min-width: 16rem;
}

.record {
  display: flex;
  flex-direction: column;
  max-height: 24rem;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  font-size: $font-size-sm;

  li {
    display: grid;
    grid-template-columns: 2rem minmax(0, 1fr) auto;
    gap: $spacing-3;
    padding: $spacing-2 0;
    border-bottom: 1px solid $border-color;
  }
}

.record__number,
.record__time {
  color: $color-text-muted;
  font-variant-numeric: tabular-nums;
}

@media (max-width: $breakpoint-md) {
  .raffle {
    grid-template-columns: 1fr;
    padding: $spacing-4;
  }
}
</style>
