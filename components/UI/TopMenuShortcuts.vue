<template>
  <div ref="root" class="shortcuts">
    <NuxtLink
      :to="cardpoolRoute"
      class="shortcuts__link"
      :class="{ 'shortcuts__link--active': onOwnCardpool }"
    >
      My Cardpool
    </NuxtLink>

    <button
      type="button"
      class="shortcuts__link"
      :class="{ 'shortcuts__link--active': open }"
      :aria-expanded="open"
      aria-controls="shortcuts-trades"
      aria-haspopup="true"
      @click="open = !open"
    >
      My open trades
      <span v-if="openTrades.length" class="shortcuts__badge">{{ openTrades.length }}</span>
      <span class="shortcuts__chevron" aria-hidden="true">{{ open ? '▴' : '▾' }}</span>
    </button>

    <Transition name="shortcuts-pop">
      <div v-if="open" id="shortcuts-trades" class="shortcuts__popover" role="region" aria-label="My open trades">
        <span class="shortcuts__corner shortcuts__corner--tl" aria-hidden="true" />
        <span class="shortcuts__corner shortcuts__corner--br" aria-hidden="true" />

        <header class="shortcuts__head">
          <span class="shortcuts__heading">Open trades</span>
          <span class="shortcuts__count">{{ openTrades.length }}</span>
        </header>

        <p v-if="!openTrades.length" class="shortcuts__empty">
          No open trades. Right-click a card in another player's cardpool to ask for it.
        </p>

        <ul v-else class="shortcuts__list">
          <li v-for="trade in sortedTrades" :key="trade.id">
            <button type="button" class="shortcut-trade" @click="openFromMenu(trade.id)">
              <PlayersPlayerPortrait :name="counterpart(trade)" :src="portrait(counterpart(trade))" :size="36" alt="" />
              <span class="shortcut-trade__body">
                <span class="shortcut-trade__title">
                  <span class="shortcut-trade__direction" aria-hidden="true">{{ isOutgoing(trade) ? '→' : '←' }}</span>
                  {{ isOutgoing(trade) ? `You asked ${trade.owner}` : `${trade.requester} asked you` }}
                </span>
                <span class="shortcut-trade__cards">
                  You get {{ cardsFor(trade).get }} · you give {{ cardsFor(trade).give }}
                </span>
              </span>
              <span class="shortcut-trade__status" :class="`shortcut-trade__status--${statusOf(trade).tone}`">{{ statusOf(trade).label }}</span>
            </button>
          </li>
        </ul>

        <NuxtLink to="/trades" class="shortcuts__all" @click="open = false">
          All trades <span aria-hidden="true">→</span>
        </NuxtLink>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatPlayerName } from '~/utils/playerNames'
import type { TradeRecord } from '~/utils/cardpool'

const route = useRoute()
const { user } = useAuth()
const { openTrades } = useOpenTrades()
const { openTrade, lastChanged } = useTradeDialog()

const open = ref(false)
const root = ref<HTMLElement | null>(null)

const profilePath = computed(() =>
  user.value ? `/players/${encodeURIComponent(formatPlayerName(user.value))}` : '/players',
)
const cardpoolRoute = computed(() => ({ path: profilePath.value, query: { tab: 'cardpool' } }))
const onOwnCardpool = computed(() => route.path === profilePath.value && route.query.tab === 'cardpool')

// The dialog changed a trade: keep the list in step without waiting for a refetch.
watch(lastChanged, (changed) => {
  if (!changed) return
  const rest = openTrades.value.filter((trade) => trade.id !== changed.id)
  openTrades.value = changed.status === 'open' ? [changed, ...rest] : rest
})

const byRecent = (left: TradeRecord, right: TradeRecord) => (right.updatedAt ?? '').localeCompare(left.updatedAt ?? '')
const sortedTrades = computed(() => [...openTrades.value].sort(byRecent))

function openFromMenu(id: string) {
  open.value = false
  openTrade(id)
}

// ── Close on outside click, Escape and page change ───────────────────────────

function onDocumentPointer(event: PointerEvent) {
  if (root.value && !root.value.contains(event.target as Node)) open.value = false
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}

watch(open, (isOpen) => {
  if (!import.meta.client) return
  if (isOpen) {
    document.addEventListener('pointerdown', onDocumentPointer)
    document.addEventListener('keydown', onKey)
  } else {
    document.removeEventListener('pointerdown', onDocumentPointer)
    document.removeEventListener('keydown', onKey)
  }
})

watch(() => route.fullPath, () => { open.value = false })

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointer)
  document.removeEventListener('keydown', onKey)
})

// ── Who is who ───────────────────────────────────────────────────────────────

function isOutgoing(trade: TradeRecord) {
  return normalizeDeckIdentityKey(trade.requester) === normalizeDeckIdentityKey(user.value ?? '')
}

function counterpart(trade: TradeRecord) {
  return isOutgoing(trade) ? trade.owner : trade.requester
}

/** requestedCards go from owner to requester, offeredCards the other way. */
function cardsFor(trade: TradeRecord) {
  const outgoing = isOutgoing(trade)
  return {
    get: (outgoing ? trade.requestedCards : trade.offeredCards).length,
    give: (outgoing ? trade.offeredCards : trade.requestedCards).length,
  }
}

function statusOf(trade: TradeRecord) {
  const outgoing = isOutgoing(trade)
  const me = outgoing ? trade.requesterConfirmed : trade.ownerConfirmed
  const them = outgoing ? trade.ownerConfirmed : trade.requesterConfirmed
  if (them && !me) return { label: 'Your turn', tone: 'turn' }
  if (me && !them) return { label: 'Waiting', tone: 'open' }
  return { label: 'Open', tone: 'open' }
}

const playerPortraits = import.meta.glob('../../assets/img/*.png', { eager: true, import: 'default' }) as Record<string, string>

function portrait(name: string) {
  return playerPortraits[`../../assets/img/${name.toLowerCase()}.png`] ?? null
}
</script>

<style lang="scss" scoped>
// Two free-floating gold buttons under the player's name: no bar behind them.
.shortcuts {
  position: absolute;
  top: calc(100% + 10px); // a little air under the bar's edge
  right: $spacing-6;
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
}

.shortcuts__link {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  @include button-minor(0.66rem);

  &--active {
    box-shadow:
      0 0 0 1px rgba(0, 0, 0, 0.6),
      0 0 0 2px rgba($color-accent-light, 0.7),
      0 0 12px rgba($color-accent, 0.45);
  }
}

// Dark on gold, the reverse of the top menu's badge.
.shortcuts__badge {
  display: inline-grid;
  place-items: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: $border-radius-full;
  background: $color-text-inverse;
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: 0.6rem;
  font-weight: $font-weight-bold;
  letter-spacing: 0;
  line-height: 1;
}

.shortcuts__chevron {
  font-size: 0.6rem;
  color: rgba($color-text-inverse, 0.7);
}

// ── Popover ──────────────────────────────────────────────────────────────────

.shortcuts__popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 50;
  width: min(24rem, calc(100vw - 2rem));
  border: 1px solid rgba($color-accent, 0.3);
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($color-accent, 0.07), transparent 65%),
    linear-gradient(180deg, #15120f, #0a0908);
  box-shadow:
    0 1.2rem 3rem rgba(0, 0, 0, 0.7),
    inset 0 0 0 3px rgba(10, 9, 8, 0.9),
    inset 0 0 0 4px rgba($color-accent, 0.1);
  color: $color-text;
}

.shortcuts__corner {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 0 solid rgba($color-accent, 0.7);
  pointer-events: none;

  &--tl { top: 5px; left: 5px; border-top-width: 1px; border-left-width: 1px; }
  &--br { right: 5px; bottom: 5px; border-right-width: 1px; border-bottom-width: 1px; }
}

.shortcuts__head {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  padding: $spacing-3 $spacing-4;
  border-bottom: 1px solid $border-color;
}

.shortcuts__heading {
  font-family: $font-family-ornament;
  font-size: $font-size-lg;
  color: $color-accent;
  letter-spacing: 0.04em;
}

.shortcuts__count {
  min-width: 22px;
  padding: 1px 6px;
  background: $color-primary;
  color: #fff;
  font-family: $font-family-ui;
  font-size: $font-size-xs;
  font-weight: $font-weight-bold;
  text-align: center;
}

.shortcuts__empty {
  padding: $spacing-4;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.shortcuts__list {
  max-height: min(60vh, 26rem);
  overflow-y: auto;
  padding: $spacing-1 0;
  list-style: none;
}

.shortcut-trade {
  appearance: none;
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto;
  align-items: center;
  gap: $spacing-3;
  width: 100%;
  padding: $spacing-2 $spacing-4;
  border: 0;
  border-left: 2px solid transparent;
  background: none;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: background $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible {
    background: rgba($color-primary, 0.12);
    border-left-color: $color-primary-light;
    outline: none;
  }
}

.shortcut-trade__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.shortcut-trade__title {
  overflow: hidden;
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.shortcut-trade__direction {
  color: $color-text-muted;
}

.shortcut-trade__cards {
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.shortcut-trade__status {
  padding: 2px 8px;
  border: 1px solid $border-color-strong;
  color: $color-text-muted;
  white-space: nowrap;
  @include ui-label(0.6rem);

  &--turn {
    border-color: rgba($color-accent, 0.7);
    color: $color-accent;
    background: rgba($color-accent, 0.08);
  }
}

.shortcuts__all {
  display: block;
  padding: $spacing-2 $spacing-4 $spacing-3;
  border-top: 1px solid $border-color;
  color: $color-accent;
  text-align: right;
  text-decoration: none;
  @include ui-label(0.66rem);

  &:hover {
    color: $color-accent-light;
  }
}

.shortcuts-pop-enter-active,
.shortcuts-pop-leave-active {
  transition: opacity 140ms ease, transform 140ms ease;
}

.shortcuts-pop-enter-from,
.shortcuts-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

// On tablet the bar wraps: keep the plate to the right edge of the wrapped bar.
@media (max-width: 960px) {
  .shortcuts {
    right: $spacing-4;
  }
}
</style>
